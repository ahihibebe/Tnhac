import {
  Bluetooth,
  Captions,
  Cast,
  Check,
  ChevronDown,
  Clock3,
  Disc3,
  Guitar,
  Heart,
  Image,
  ListMusic,
  ListOrdered,
  Mic,
  Moon,
  MoreVertical,
  Pause,
  Play,
  Power,
  Repeat,
  Repeat1,
  Settings,
  Shuffle,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Sparkles,
  Speaker,
  Tag,
  Users,
  Volume2,
  VolumeX,
  Waves,
  X,
} from 'lucide-react';
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type CSSProperties,
} from 'react';
import { CatPawPlayIcon, CatPawStepIcon } from './components/CatPawPlayButton';
import { KnittedPlayerWidget, MiniPlayerWaveform } from './components/KnittedPlayerWidget';
import { MarioSeekbar } from './components/MarioSeekbar';
import { MarqueeText, type MarqueeLine } from './components/MarqueeText';
import { TrackCoverImage } from './components/TrackCoverImage';
import { TTPodVisualizer, type VisualizerLyricsSearchState } from './components/TTPodVisualizer';
import { flyCoverToMiniPlayerWithGlow, triggerSpringGlowTap } from './utils/tapEffects';
import tnhacKnittedIcon from './assets/images/tnhac_knitted_icon_1796478106560.jpg';
import type { LibrarySourceTab } from './components/LibraryPanel';
import type { TrackMetadataSavePayload } from './components/TrackEditModal';

const AdminPanel = lazy(() =>
  import('./components/AdminPanel').then((m) => ({ default: m.AdminPanel }))
);
const AppearanceDrawer = lazy(() =>
  import('./components/AppearanceDrawer').then((m) => ({ default: m.AppearanceDrawer }))
);
const CastModal = lazy(() =>
  import('./components/CastModal').then((m) => ({ default: m.CastModal }))
);
const LibraryPanel = lazy(() =>
  import('./components/LibraryPanel').then((m) => ({ default: m.LibraryPanel }))
);
const OfflinePanel = lazy(() =>
  import('./components/OfflinePanel').then((m) => ({ default: m.OfflinePanel }))
);
const TrackEditModal = lazy(() =>
  import('./components/TrackEditModal').then((m) => ({ default: m.TrackEditModal }))
);
import { useChromecast } from './hooks/useChromecast';
import { useIsLandscapeScroll } from './hooks/useViewport';
import { useMultiDeviceSync, type RoomPlaybackState } from './hooks/useMultiDeviceSync';
import { useWifiP2pAudio } from './hooks/useWifiP2pAudio';
import type {
  AppearanceSettings,
  B2ConfigStatus,
  EqPresetId,
  FormatFilter,
  OfflineSortBy,
  RepeatMode,
  Track,
  VisualizerMode,
} from './types/music';
import {
  getServerBaseUrl,
  isCapacitorNative,
  readJsonResponse,
  resolveApiUrl,
} from './utils/api';
import {
  directB2FetchAudioBlobUrl,
  directB2SyncTracks,
  loadCachedDirectB2Tracks,
  loadDirectB2Credentials,
} from './utils/directB2';
import {
  buildLineKaraokeTokens,
  formatBitAndKhz,
  formatFileSize,
  formatTime,
  isHiResAudio,
  isLosslessAudio,
  matchesFormatFilter,
  parseLyrics,
  resolveTrackFolderName,
} from './utils/format';
import {
  deleteLrcFromTnhacStorage,
  loadLrcFromTnhacStorage,
  saveLrcToTnhacStorage,
  searchOnlineLyrics,
} from './utils/lyricsOnline';
import {
  decodeAlacMp4ToWavBlob,
  getAlternativeMimeCandidatesForBlob,
  inspectMp4Blob,
  transcodeBlobViaAudioContextToWav,
  type Mp4InspectionResult,
} from './utils/audioFallbackDecoder';
import {
  addNativeMediaControlListener,
  addNativeVolumeChangeListener,
  clearOfflineIdb,
  consumeNativePendingWidgetAction,
  exitNativeApp,
  filesToOfflineTracks,
  getNativeSystemVolume,
  getOfflineTrackBlob,
  hasNativeOfflineScanner,
  loadOfflineTracksFromIdb,
  rebindNativeProxyTracks,
  refreshOfflineTracksLibrary,
  scanDirectoryWithPicker,
  setNativeBackgroundPlaybackState,
  setNativeSystemVolume,
  updateNativeWidgetLyrics,
  updateOfflineTrackMetadataInIdb,
  type OfflineScanProgress,
  type SystemVolumeInfo,
} from './utils/offlineScanner';
import { getUiThemePalette, isValidUiThemeColor, resolveUiColor } from './utils/themeColors';
import {
  isValidHapticVibrateStyle,
  playUiSound,
  setUiHapticStyle,
  setUiHapticsEnabled,
  setUiMenuHapticsEnabled,
  setUiSoundsEnabled,
} from './utils/uiSounds';

type AppTab = 'player' | 'library' | 'offline' | 'admin';

const DEFAULT_APPEARANCE: AppearanceSettings = {
  wallpaperUrl: '',
  whiteVeilOpacity: 85,
  surfaceOpacity: 92,
  barOpacity: 92,
  blurAmount: 10,
  defaultCoverUrl: '',
  defaultCoverOpacity: 100,
  defaultCoverScale: 100,
  defaultCoverOffsetX: 0,
  defaultCoverOffsetY: 0,
  marqueeTxtFileName: '',
  marqueeTxtLines: [],
  knittedWidgetEnabled: true,
  widgetSize: 'medium',
  widgetWidth: 264,
  widgetGlassOpacity: 22,
  miniBarGlassOpacity: 24,
  visualizerBarColor: '#0ea5e9',
  visualizerBarOpacity: 72,
  seekbarMarioStyle: 'pixel-mario',
  playlistScrollbarStyle: 'cute-cat',
  playButtonStyle: 'cat-paw',
  uiThemeColor: 'auto',
  glass3dEnabled: true,
  buttonSoundsEnabled: true,
  shakeToNextEnabled: true,
  hapticVibrateEnabled: true,
  menuHapticEnabled: true,
  hapticVibrateStyle: 'standard',
};

const APPEARANCE_STORAGE_KEY = 'ttpod_white_appearance_v1';
const FAVORITES_STORAGE_KEY = 'ttpod_white_favorites_v1';
const TRACK_META_OVERRIDES_STORAGE_KEY = 'tnhac_track_meta_overrides_v1';
const LAST_TRACK_ID_STORAGE_KEY = 'tnhac_last_track_id_v1';
const PLAY_COUNTS_STORAGE_KEY = 'tnhac_play_counts_v1';
const OFFLINE_FORMAT_FILTER_STORAGE_KEY = 'tnhac_offline_format_filter_v1';
const OFFLINE_SORT_BY_STORAGE_KEY = 'tnhac_offline_sort_by_v1';
const PLAYBACK_SCOPE_STORAGE_KEY = 'tnhac_playback_scope_v1';
const PLAYBACK_FOLDER_STORAGE_KEY = 'tnhac_playback_folder_v1';

type PlaybackScope = 'all' | 'library' | 'offline' | 'folder';

type SleepTimerState =
  | { mode: 'tracks'; remainingTracks: number }
  | { mode: 'clock'; targetTimestampMs: number; label: string; isTomorrow: boolean };

function formatTimeInputFromMs(ms: number): string {
  const d = new Date(ms);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

function computeNextClockTarget(timeStr: string, nowMs = Date.now()): {
  targetTimestampMs: number;
  label: string;
  isTomorrow: boolean;
} {
  const match = /^(\d{1,2}):(\d{2})$/.exec((timeStr || '').trim());
  const now = new Date(nowMs);
  if (!match) {
    const fallbackMs = nowMs + 30 * 60 * 1000;
    return {
      targetTimestampMs: fallbackMs,
      label: formatTimeInputFromMs(fallbackMs),
      isTomorrow: new Date(fallbackMs).getDate() !== now.getDate(),
    };
  }
  const hours = Math.min(23, Math.max(0, Number(match[1])));
  const minutes = Math.min(59, Math.max(0, Number(match[2])));
  const candidate = new Date(now);
  candidate.setHours(hours, minutes, 0, 0);
  let isTomorrow = false;
  if (candidate.getTime() <= nowMs + 5000) {
    candidate.setDate(candidate.getDate() + 1);
    isTomorrow = true;
  }
  return {
    targetTimestampMs: candidate.getTime(),
    label: `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`,
    isTomorrow,
  };
}

function formatSleepCountdownMs(diffMs: number): string {
  const totalSec = Math.max(0, Math.ceil(diffMs / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

const VALID_FORMAT_FILTERS: ReadonlySet<string> = new Set([
  'all',
  'hires',
  'lossless',
  'wav',
  'flac',
  'mp3',
  'm4a',
  'ogg',
  '320',
  '128',
]);

function loadSavedFormatFilter(): FormatFilter {
  try {
    const raw = localStorage.getItem(OFFLINE_FORMAT_FILTER_STORAGE_KEY);
    if (raw && VALID_FORMAT_FILTERS.has(raw)) {
      return raw as FormatFilter;
    }
  } catch {
    // Ignore storage errors
  }
  return 'all';
}

const VI_COLLATOR = new Intl.Collator('vi', { sensitivity: 'base' });
const EMPTY_PLAY_COUNTS: Record<string, number> = {};

function loadSavedOfflineSortBy(): OfflineSortBy {
  try {
    const raw = localStorage.getItem(OFFLINE_SORT_BY_STORAGE_KEY);
    if (raw === 'mostPlayed' || raw === 'name') {
      return raw;
    }
  } catch {
    // Ignore storage errors
  }
  return 'name';
}

function loadSavedPlaybackScope(): PlaybackScope {
  try {
    const raw = localStorage.getItem(PLAYBACK_SCOPE_STORAGE_KEY);
    if (raw === 'all' || raw === 'library' || raw === 'offline' || raw === 'folder') {
      return raw;
    }
  } catch {
    // Ignore storage errors
  }
  return 'offline';
}

function loadSavedPlaybackFolder(): string {
  try {
    return localStorage.getItem(PLAYBACK_FOLDER_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

function loadSavedPlayCounts(): Record<string, number> {
  try {
    const raw = localStorage.getItem(PLAY_COUNTS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
        out[k] = v;
      }
    }
    return out;
  } catch {
    return {};
  }
}

interface TrackMetaOverride {
  title?: string;
  artist?: string;
  album?: string;
  coverUrl?: string | null;
}

function loadTrackMetaOverrides(): Record<string, TrackMetaOverride> {
  try {
    const raw = localStorage.getItem(TRACK_META_OVERRIDES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, TrackMetaOverride>) : {};
  } catch {
    return {};
  }
}

function saveTrackMetaOverride(trackId: string, override: TrackMetaOverride) {
  if (!trackId) return;
  try {
    const map = loadTrackMetaOverrides();
    map[trackId] = { ...(map[trackId] || {}), ...override };
    localStorage.setItem(TRACK_META_OVERRIDES_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

function applyTrackMetaOverrides(list: Track[]): Track[] {
  const map = loadTrackMetaOverrides();
  if (Object.keys(map).length === 0) return list;
  return list.map((track) => {
    const ov = map[track.id];
    if (!ov) return track;
    return {
      ...track,
      title: ov.title ?? track.title,
      artist: ov.artist ?? track.artist,
      album: ov.album ?? track.album,
      coverUrl: ov.coverUrl === null ? undefined : ov.coverUrl ?? track.coverUrl,
    };
  });
}

const VISUALIZER_OPTIONS: Array<{ id: VisualizerMode; label: string }> = [
  { id: 'bars', label: 'Sóng cột' },
  { id: 'wave', label: 'Sóng lượn' },
  { id: 'disc', label: 'Đĩa xoay' },
  { id: 'cover', label: 'Ảnh bìa' },
  { id: 'lyrics', label: 'Lời bài hát' },
];

const EQ_PRESETS: Record<EqPresetId, { label: string; gains: number[] }> = {
  flat: { label: 'Mặc định', gains: [0, 0, 0, 0, 0] },
  bass: { label: 'Bass ấm', gains: [5, 3, 0, -1, 1] },
  crystal: { label: 'Trong trẻo', gains: [1, 0, 2, 4, 5] },
  acoustic: { label: 'Acoustic', gains: [3, 1, 2, 3, 2] },
  vocal: { label: 'Giọng hát', gains: [-2, 1, 4, 3, 0] },
};

const EQ_FREQUENCIES = [60, 230, 910, 3600, 14000];

function VisualizerModeIcon({
  mode,
  className = 'w-3.5 h-3.5',
}: {
  mode: VisualizerMode;
  className?: string;
}) {
  if (mode === 'bars') {
    return (
      <svg viewBox="0 0 16 16" fill="currentColor" className={className} aria-hidden="true">
        <rect x="1.5" y="7" width="2.4" height="7.5" rx="1" />
        <rect x="5" y="2.5" width="2.4" height="12" rx="1" />
        <rect x="8.5" y="5" width="2.4" height="9.5" rx="1" />
        <rect x="12" y="8.5" width="2.4" height="6" rx="1" />
      </svg>
    );
  }
  if (mode === 'wave') return <Waves className={className} />;
  if (mode === 'disc') return <Disc3 className={className} />;
  if (mode === 'lyrics') return <Captions className={className} />;
  return <Image className={className} />;
}

function EqPresetIcon({
  preset,
  className = 'w-3.5 h-3.5',
}: {
  preset: EqPresetId;
  className?: string;
}) {
  if (preset === 'bass') return <Speaker className={className} />;
  if (preset === 'crystal') return <Sparkles className={className} />;
  if (preset === 'acoustic') return <Guitar className={className} />;
  if (preset === 'vocal') return <Mic className={className} />;
  return <SlidersHorizontal className={className} />;
}

const FORMAT_FILTER_OPTIONS: Array<{ id: FormatFilter; label: string }> = [
  { id: 'all', label: 'Tất cả' },
  { id: 'flac', label: 'FLAC' },
  { id: 'wav', label: 'WAV' },
  { id: 'mp3', label: 'MP3' },
  { id: 'm4a', label: 'M4A / AAC' },
  { id: 'ogg', label: 'OGG' },
  { id: '320', label: '320k' },
  { id: '128', label: '128k' },
];

const OFFLINE_FORMAT_FILTER_OPTIONS: Array<{ id: FormatFilter; label: string }> = [
  { id: 'all', label: 'Tất cả' },
  { id: 'hires', label: 'Hi-Res' },
  { id: 'lossless', label: 'Lossless' },
  ...FORMAT_FILTER_OPTIONS.filter((opt) => opt.id !== 'all'),
];

function loadSavedAppearance(): AppearanceSettings {
  try {
    const raw = localStorage.getItem(APPEARANCE_STORAGE_KEY);
    if (!raw) return DEFAULT_APPEARANCE;
    const parsed = JSON.parse(raw) as Partial<AppearanceSettings>;
    return {
      wallpaperUrl: typeof parsed.wallpaperUrl === 'string' ? parsed.wallpaperUrl : '',
      whiteVeilOpacity:
        typeof parsed.whiteVeilOpacity === 'number' ? parsed.whiteVeilOpacity : 85,
      surfaceOpacity:
        typeof parsed.surfaceOpacity === 'number' ? parsed.surfaceOpacity : 92,
      barOpacity:
        typeof parsed.barOpacity === 'number'
          ? parsed.barOpacity
          : typeof parsed.surfaceOpacity === 'number'
            ? parsed.surfaceOpacity
            : 92,
      blurAmount: typeof parsed.blurAmount === 'number' ? parsed.blurAmount : 10,
      defaultCoverUrl:
        typeof parsed.defaultCoverUrl === 'string' ? parsed.defaultCoverUrl : '',
      defaultCoverOpacity:
        typeof parsed.defaultCoverOpacity === 'number' ? parsed.defaultCoverOpacity : 100,
      defaultCoverScale:
        typeof parsed.defaultCoverScale === 'number' ? parsed.defaultCoverScale : 100,
      defaultCoverOffsetX:
        typeof parsed.defaultCoverOffsetX === 'number' ? parsed.defaultCoverOffsetX : 0,
      defaultCoverOffsetY:
        typeof parsed.defaultCoverOffsetY === 'number' ? parsed.defaultCoverOffsetY : 0,
      marqueeTxtFileName:
        typeof parsed.marqueeTxtFileName === 'string' ? parsed.marqueeTxtFileName : '',
      marqueeTxtLines: Array.isArray(parsed.marqueeTxtLines)
        ? parsed.marqueeTxtLines
            .filter((item): item is string => typeof item === 'string')
            .map((item) => item.trim())
            .filter(Boolean)
        : [],
      knittedWidgetEnabled:
        typeof parsed.knittedWidgetEnabled === 'boolean' ? parsed.knittedWidgetEnabled : true,
      widgetSize:
        parsed.widgetSize === 'compact' ||
        parsed.widgetSize === 'medium' ||
        parsed.widgetSize === 'large'
          ? parsed.widgetSize
          : 'medium',
      widgetWidth:
        typeof parsed.widgetWidth === 'number' && Number.isFinite(parsed.widgetWidth)
          ? Math.max(200, Math.min(360, parsed.widgetWidth))
          : 264,
      widgetGlassOpacity:
        typeof parsed.widgetGlassOpacity === 'number' &&
        Number.isFinite(parsed.widgetGlassOpacity)
          ? Math.max(6, Math.min(75, parsed.widgetGlassOpacity))
          : 22,
      miniBarGlassOpacity:
        typeof parsed.miniBarGlassOpacity === 'number' &&
        Number.isFinite(parsed.miniBarGlassOpacity)
          ? Math.max(0, Math.min(95, parsed.miniBarGlassOpacity))
          : 24,
      visualizerBarColor:
        typeof parsed.visualizerBarColor === 'string' &&
        /^#[0-9a-fA-F]{6}$/.test(parsed.visualizerBarColor)
          ? parsed.visualizerBarColor
          : '#0ea5e9',
      visualizerBarOpacity:
        typeof parsed.visualizerBarOpacity === 'number' &&
        Number.isFinite(parsed.visualizerBarOpacity)
          ? Math.max(10, Math.min(100, parsed.visualizerBarOpacity))
          : 72,
      seekbarMarioStyle:
        parsed.seekbarMarioStyle === 'cat-yarn' ||
        parsed.seekbarMarioStyle === 'pixel-mario' ||
        parsed.seekbarMarioStyle === 'fire-mario' ||
        parsed.seekbarMarioStyle === 'ice-mario' ||
        parsed.seekbarMarioStyle === 'luigi' ||
        parsed.seekbarMarioStyle === 'star-mario'
          ? parsed.seekbarMarioStyle
          : 'pixel-mario',
      playlistScrollbarStyle:
        parsed.playlistScrollbarStyle === 'cute-cat' ||
        parsed.playlistScrollbarStyle === 'yarn-roll' ||
        parsed.playlistScrollbarStyle === 'cat-paw' ||
        parsed.playlistScrollbarStyle === 'music-cloud' ||
        parsed.playlistScrollbarStyle === 'mario'
          ? parsed.playlistScrollbarStyle
          : 'cute-cat',
      playButtonStyle:
        parsed.playButtonStyle === 'cat-paw' || parsed.playButtonStyle === 'classic'
          ? parsed.playButtonStyle
          : 'cat-paw',
      uiThemeColor: isValidUiThemeColor(parsed.uiThemeColor) ? parsed.uiThemeColor : 'auto',
      glass3dEnabled:
        typeof parsed.glass3dEnabled === 'boolean' ? parsed.glass3dEnabled : true,
      buttonSoundsEnabled:
        typeof parsed.buttonSoundsEnabled === 'boolean' ? parsed.buttonSoundsEnabled : true,
      shakeToNextEnabled:
        typeof parsed.shakeToNextEnabled === 'boolean' ? parsed.shakeToNextEnabled : true,
      hapticVibrateEnabled:
        typeof parsed.hapticVibrateEnabled === 'boolean' ? parsed.hapticVibrateEnabled : true,
      menuHapticEnabled:
        typeof parsed.menuHapticEnabled === 'boolean' ? parsed.menuHapticEnabled : true,
      hapticVibrateStyle: isValidHapticVibrateStyle(parsed.hapticVibrateStyle)
        ? parsed.hapticVibrateStyle
        : 'standard',
    };
  } catch {
    return DEFAULT_APPEARANCE;
  }
}

function loadSavedFavorites(): string[] {
  try {
    const raw = localStorage.getItem(FAVORITES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('player');
  const activeTabRef = useRef<AppTab>(activeTab);
  activeTabRef.current = activeTab;
  const [visitedTabs, setVisitedTabs] = useState<{ library: boolean; offline: boolean }>({
    library: false,
    offline: false,
  });
  useEffect(() => {
    if (activeTab === 'library' || activeTab === 'offline') {
      setVisitedTabs((prev) =>
        prev[activeTab] ? prev : { ...prev, [activeTab]: true }
      );
    }
  }, [activeTab]);
  const [tracks, setTracks] = useState<Track[]>([]);
  const [offlineTracks, setOfflineTracks] = useState<Track[]>([]);
  const [remoteTracks, setRemoteTracks] = useState<Track[]>([]);
  const [b2Status, setB2Status] = useState<B2ConfigStatus>({
    configured: false,
    keyIdMasked: '',
    bucketName: '',
    bucketId: '',
    source: 'none',
  });
  const [, setLoadingTracks] = useState(true);
  const [, setTracksError] = useState('');

  // Offline scanner state
  const [scanningOffline, setScanningOffline] = useState(false);
  const [offlineMessage, setOfflineMessage] = useState('');
  const [offlineScanStats, setOfflineScanStats] = useState<{
    phase: 'discovering' | 'scanning' | 'saving' | 'done';
    folderName: string;
    scanned: number;
    total: number;
    currentFileName?: string;
    hiResCount: number;
    losslessCount: number;
  } | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);

  // Playback state
  const [currentTrackId, setCurrentTrackId] = useState<string | null>(() => {
    try {
      return localStorage.getItem(LAST_TRACK_ID_STORAGE_KEY) || null;
    } catch {
      return null;
    }
  });
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const currentTimeRef = useRef(0);
  currentTimeRef.current = currentTime;
  const lastUiTimePushRef = useRef(0);
  const pushCurrentTime = useCallback((timeSec: number, force = false) => {
    const safe = Number.isFinite(timeSec) ? timeSec : 0;
    currentTimeRef.current = safe;
    if (force || safe === 0 || Math.abs(safe - lastUiTimePushRef.current) >= 0.25) {
      lastUiTimePushRef.current = safe;
      setCurrentTime(safe);
    }
  }, []);
  const getLiveCurrentTime = useCallback(() => currentTimeRef.current, []);
  const handleCloseSettings = useCallback(() => setSettingsOpen(false), []);
  const handleOpenAdminFromSettings = useCallback(() => setActiveTab('admin'), []);
  const handleOpenPlayer = useCallback(() => {
    setActiveTab('player');
  }, []);
  const [duration, setDuration] = useState(0);
  const [trackEnded, setTrackEnded] = useState(false);
  const [volume, setVolume] = useState(0.85);
  const [muted, setMuted] = useState(false);
  const [showVolumePopover, setShowVolumePopover] = useState(false);
  const [systemVolumeInfo, setSystemVolumeInfo] = useState<SystemVolumeInfo | null>(null);
  const volumePopoverRef = useRef<HTMLDivElement | null>(null);
  const preMuteVolumeRef = useRef<number>(0.85);
  const isAdjustingVolumeRef = useRef(false);
  const volumeCloseTimerRef = useRef<number | null>(null);
  const lastNativeVolumePushRef = useRef<number>(0);
  const [shuffle, setShuffle] = useState(false);
  const [repeatMode, setRepeatMode] = useState<RepeatMode>('all');
  const [audioError, setAudioError] = useState('');
  const [useCorsFallback, setUseCorsFallback] = useState(false);

  // Visualizer & EQ state
  const [visualizerMode, setVisualizerMode] = useState<VisualizerMode>('bars');
  const visualizerModeRef = useRef<VisualizerMode>(visualizerMode);
  visualizerModeRef.current = visualizerMode;
  const [eqPreset, setEqPreset] = useState<EqPresetId>('flat');
  const eqPresetRef = useRef<EqPresetId>(eqPreset);
  eqPresetRef.current = eqPreset;
  const [openToolbarMenu, setOpenToolbarMenu] = useState<'visualizer' | 'eq' | 'trackMore' | null>(null);
  const [trackEditMode, setTrackEditMode] = useState<'tag' | 'cover' | null>(null);
  const [sleepTimer, setSleepTimer] = useState<SleepTimerState | null>(null);
  const sleepTimerRef = useRef<SleepTimerState | null>(null);
  sleepTimerRef.current = sleepTimer;
  const [sleepModalOpen, setSleepModalOpen] = useState(false);
  const [sleepModalTab, setSleepModalTab] = useState<'tracks' | 'clock'>('tracks');
  const [sleepTrackDraft, setSleepTrackDraft] = useState<number>(3);
  const [sleepTimeDraft, setSleepTimeDraft] = useState<string>(() =>
    formatTimeInputFromMs(Date.now() + 30 * 60 * 1000)
  );
  const [sleepClockNow, setSleepClockNow] = useState<number>(() => Date.now());
  const isLandscapeScroll = useIsLandscapeScroll();
  const [appExitedBanner, setAppExitedBanner] = useState(false);
  const toolbarRef = useRef<HTMLDivElement | null>(null);
  const [lyricsSearchState, setLyricsSearchState] = useState<VisualizerLyricsSearchState>({
    searching: false,
  });
  const [openLyricsCreatorSignal, setOpenLyricsCreatorSignal] = useState<{
    seq: number;
    trackId?: string;
  } | null>(null);

  useEffect(() => {
    if (!openToolbarMenu && !showVolumePopover && !sleepModalOpen) return;
    const handlePointerDown = (ev: PointerEvent) => {
      if (
        openToolbarMenu &&
        toolbarRef.current &&
        !toolbarRef.current.contains(ev.target as Node)
      ) {
        setOpenToolbarMenu(null);
      }
      if (
        showVolumePopover &&
        volumePopoverRef.current &&
        !volumePopoverRef.current.contains(ev.target as Node)
      ) {
        setShowVolumePopover(false);
      }
    };
    const handleKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        setOpenToolbarMenu(null);
        setShowVolumePopover(false);
        setSleepModalOpen(false);
      }
    };
    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [openToolbarMenu, showVolumePopover, sleepModalOpen]);

  // Search, Filters & Favorites
  const [searchQuery, setSearchQuery] = useState('');
  const [librarySourceTab, setLibrarySourceTab] = useState<LibrarySourceTab>('all');
  const [formatFilter, setFormatFilter] = useState<FormatFilter>(loadSavedFormatFilter);
  const [offlineFormatFilter, setOfflineFormatFilter] = useState<FormatFilter>('all');
  const [offlineSortBy, setOfflineSortBy] = useState<OfflineSortBy>(loadSavedOfflineSortBy);
  const [playbackScope, setPlaybackScope] = useState<PlaybackScope>(loadSavedPlaybackScope);
  const [playbackFolder, setPlaybackFolder] = useState<string>(loadSavedPlaybackFolder);
  const [playCounts, setPlayCounts] = useState<Record<string, number>>(loadSavedPlayCounts);
  const [favorites, setFavorites] = useState<string[]>(loadSavedFavorites);
  const [jumpToTrackSignal, setJumpToTrackSignal] = useState<{
    trackId: string;
    seq: number;
  } | null>(null);

  const recordTrackPlay = useCallback((trackId: string) => {
    if (!trackId) return;
    setPlayCounts((prev) => {
      const next = { ...prev, [trackId]: (prev[trackId] || 0) + 1 };
      try {
        localStorage.setItem(PLAY_COUNTS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage quota errors
      }
      return next;
    });
  }, []);
  const playerSectionRef = useRef<HTMLElement | null>(null);
  const [playerDragY, setPlayerDragY] = useState(0);
  const [isPlayerDragging, setIsPlayerDragging] = useState(false);
  const [diceShaking, setDiceShaking] = useState(false);
  const diceShakeTimerRef = useRef<number | null>(null);

  // Settings & Cast Modal
  const [appearance, setAppearance] = useState<AppearanceSettings>(loadSavedAppearance);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [castModalOpen, setCastModalOpen] = useState(false);

  const activeBottomTabIdx =
    settingsOpen || activeTab === 'admin'
      ? 3
      : activeTab === 'offline'
        ? 2
        : activeTab === 'library'
          ? 1
          : 0;
  const bottomNavRef = useRef<HTMLElement | null>(null);
  const prevBottomTabIdxRef = useRef(activeBottomTabIdx);

  useLayoutEffect(() => {
    const prevIdx = prevBottomTabIdxRef.current;
    if (prevIdx === activeBottomTabIdx) return;
    const dir = activeBottomTabIdx > prevIdx ? 1 : -1;
    prevBottomTabIdxRef.current = activeBottomTabIdx;
    if (typeof window === 'undefined') return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const navEl = bottomNavRef.current;
    if (!navEl) return;

    const labelEl = navEl.querySelector(
      `[data-bottom-tab-idx="${activeBottomTabIdx}"] [data-bottom-tab-label="true"]`
    ) as HTMLElement | null;
    if (labelEl && typeof labelEl.animate === 'function') {
      try {
        labelEl.getAnimations?.().forEach((a) => a.cancel());
        labelEl.animate(
          [
            {
              transform: `translate3d(${-dir * 20}px, 0, 0) scale(0.76)`,
              opacity: 0.35,
            },
            {
              offset: 0.56,
              transform: `translate3d(${dir * 3}px, 0, 0) scale(1.18)`,
              opacity: 1,
            },
            {
              transform: 'translate3d(0px, 0, 0) scale(1.06)',
              opacity: 1,
            },
          ],
          {
            duration: 330,
            easing: 'cubic-bezier(0.22, 1.4, 0.36, 1)',
          }
        );
      } catch {
        // Ignore animation errors
      }
    }

    const iconEl = navEl.querySelector(
      `[data-bottom-tab-idx="${activeBottomTabIdx}"] [data-bottom-tab-icon="true"]`
    ) as HTMLElement | null;
    if (iconEl && typeof iconEl.animate === 'function') {
      try {
        iconEl.getAnimations?.().forEach((a) => a.cancel());
        iconEl.animate(
          [
            { transform: `translate3d(${-dir * 10}px, 0, 0) scale(0.84)` },
            { offset: 0.56, transform: `translate3d(${dir * 1.5}px, 0, 0) scale(1.16)` },
            { transform: 'translate3d(0px, 0, 0) scale(1.05)' },
          ],
          {
            duration: 310,
            easing: 'cubic-bezier(0.22, 1.4, 0.36, 1)',
          }
        );
      } catch {
        // Ignore animation errors
      }
    }
  }, [activeBottomTabIdx]);

  // Admin auth token held strictly in React memory (never localStorage)
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [adminUsername, setAdminUsername] = useState<string | null>(null);

  // Audio + Web Audio API refs (dual element for CORS-free fallback)
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const plainAudioRef = useRef<HTMLAudioElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const eqNodesRef = useRef<BiquadFilterNode[]>([]);
  const sourceNodeRef = useRef<MediaElementAudioSourceNode | null>(null);
  const [analyserState, setAnalyserState] = useState<AnalyserNode | null>(null);
  const directBlobCacheRef = useRef<Map<string, string>>(new Map());
  const widgetCoverDataCacheRef = useRef<Map<string, string>>(new Map());
  const rehydratedAudioUrlRef = useRef<{ trackId: string; url: string } | null>(null);
  const preResolvedNextRef = useRef<{ trackId: string; url: string } | null>(null);
  const pausedResumeSeekRef = useRef<{ trackId: string; timeSec: number } | null>(null);
  const diagnoseInFlightRef = useRef<Map<string, Promise<void>>>(new Map());
  const suppressingSyncBroadcastRef = useRef(false);
  const useCorsFallbackRef = useRef(useCorsFallback);
  useCorsFallbackRef.current = useCorsFallback;
  const plainFallbackReasonRef = useRef<'none' | 'background' | 'cors'>('none');
  const backgroundRestoreInFlightRef = useRef(false);
  const backgroundHandoffInFlightRef = useRef(false);
  const [nativeMediaSyncSeq, setNativeMediaSyncSeq] = useState(0);
  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;
  const volumeRef = useRef(volume);
  volumeRef.current = volume;
  const mutedRef = useRef(muted);
  mutedRef.current = muted;
  const currentTrackIdRef = useRef(currentTrackId);
  currentTrackIdRef.current = currentTrackId;
  const [isAppHidden, setIsAppHidden] = useState<boolean>(() =>
    typeof document !== 'undefined' ? document.hidden : false
  );
  const playAttemptIdRef = useRef(0);
  const endedHandledAttemptRef = useRef(-1);
  const backgroundTrimTimerRef = useRef<number | null>(null);

  const getActiveAudioEl = useCallback(() => {
    return useCorsFallbackRef.current ? plainAudioRef.current : audioRef.current;
  }, []);

  const releaseAudioElement = useCallback((el: HTMLAudioElement | null) => {
    if (!el) return;
    const hasLoadedSource = Boolean(el.getAttribute('src') || el.src || el.dataset.trackId);
    try {
      el.pause();
      el.preload = 'none';
      if (hasLoadedSource) {
        el.removeAttribute('src');
        delete el.dataset.trackId;
        el.load();
      }
    } catch {
      // Ignore decoder teardown errors
    }
  }, []);

  const seekElementSafely = useCallback((el: HTMLAudioElement, targetSec: number) => {
    if (!Number.isFinite(targetSec) || targetSec <= 0) return;
    const apply = () => {
      try {
        const dur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : targetSec;
        el.currentTime = Math.min(dur, Math.max(0, targetSec));
      } catch {
        // Ignore seek before metadata
      }
    };
    if (el.readyState >= 1) {
      apply();
    } else {
      el.addEventListener('loadedmetadata', apply, { once: true });
    }
  }, []);

  // Combined catalog (Online/Server + Scanned Offline + Remote synced)
  const allTracks = useMemo(() => {
    const base = [...tracks, ...offlineTracks];
    const ids = new Set(base.map((t) => t.id));
    const extras = remoteTracks.filter((rt) => !ids.has(rt.id));
    return [...base, ...extras];
  }, [tracks, offlineTracks, remoteTracks]);
  const allTracksRef = useRef<Track[]>(allTracks);
  allTracksRef.current = allTracks;
  const pendingWidgetActionRef = useRef<'play' | 'next' | 'prev' | null>(null);

  useEffect(() => {
    if (!currentTrackId) return;
    try {
      localStorage.setItem(LAST_TRACK_ID_STORAGE_KEY, currentTrackId);
    } catch {
      // Ignore storage quota issues
    }
  }, [currentTrackId]);

  // Persist appearance preferences
  useEffect(() => {
    try {
      localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify(appearance));
    } catch {
      // Ignore storage quota issues
    }
  }, [appearance]);

  // Persist favorite track IDs
  useEffect(() => {
    try {
      localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(favorites));
    } catch {
      // Ignore storage issues
    }
  }, [favorites]);

  // Persist offline format filter, sort order, and remembered playback scope/folder
  useEffect(() => {
    try {
      localStorage.setItem(OFFLINE_FORMAT_FILTER_STORAGE_KEY, formatFilter);
    } catch {
      // Ignore storage issues
    }
  }, [formatFilter]);

  useEffect(() => {
    try {
      localStorage.setItem(OFFLINE_SORT_BY_STORAGE_KEY, offlineSortBy);
    } catch {
      // Ignore storage issues
    }
  }, [offlineSortBy]);

  useEffect(() => {
    try {
      localStorage.setItem(PLAYBACK_SCOPE_STORAGE_KEY, playbackScope);
    } catch {
      // Ignore storage issues
    }
  }, [playbackScope]);

  useEffect(() => {
    try {
      localStorage.setItem(PLAYBACK_FOLDER_STORAGE_KEY, playbackFolder);
    } catch {
      // Ignore storage issues
    }
  }, [playbackFolder]);

  // Idle-preload lazy panels/drawer after initial paint settles so startup stays snappy
  useEffect(() => {
    let cancelled = false;
    let stepTimer: number | null = null;
    const scheduleIdle = (cb: () => void, fallbackMs: number): (() => void) => {
      const win = window as Window & {
        requestIdleCallback?: (fn: () => void, opts?: { timeout: number }) => number;
        cancelIdleCallback?: (id: number) => void;
      };
      if (typeof win.requestIdleCallback === 'function') {
        const id = win.requestIdleCallback(cb, { timeout: fallbackMs });
        return () => win.cancelIdleCallback?.(id);
      }
      const tid = window.setTimeout(cb, fallbackMs);
      return () => window.clearTimeout(tid);
    };

    const cancelIdle = scheduleIdle(() => {
      if (cancelled) return;
      void import('./components/OfflinePanel');
      stepTimer = window.setTimeout(() => {
        if (cancelled) return;
        void import('./components/AppearanceDrawer');
        void import('./components/LibraryPanel');
      }, 450);
    }, 1400);

    return () => {
      cancelled = true;
      cancelIdle();
      if (stepTimer !== null) window.clearTimeout(stepTimer);
    };
  }, []);

  // Load persisted offline tracks from IndexedDB on boot + warm native proxy after app updates
  useEffect(() => {
    let active = true;
    let bgTimer: number | null = null;
    loadOfflineTracksFromIdb().then(async (saved) => {
      if (!active) return;
      if (saved.length > 0) {
        const rebound = await rebindNativeProxyTracks(saved);
        if (active && rebound.length > 0) {
          setOfflineTracks(rebound);
          setCurrentTrackId((prev) => prev || rebound[0].id);
        }
      }
      if (active && hasNativeOfflineScanner()) {
        // Defer full native MediaStore refresh when cached tracks are already hydrated
        const refreshDelayMs = saved.length > 0 ? 2600 : 450;
        bgTimer = window.setTimeout(() => {
          if (!active) return;
          void refreshOfflineTracksLibrary()
            .then((res) => {
              if (!active || !res.replacedAll || res.tracks.length === 0) return;
              setOfflineTracks((prev) => {
                const prevLyrics = new Map(
                  prev.filter((t) => t.lyrics).map((t) => [`${t.fileName}:${t.fileSize}`, t.lyrics])
                );
                return res.tracks.map((t) => {
                  const cachedLyrics = prevLyrics.get(`${t.fileName}:${t.fileSize}`);
                  return cachedLyrics && !t.lyrics ? { ...t, lyrics: cachedLyrics } : t;
                });
              });
            })
            .catch(() => {});
        }, refreshDelayMs);
      }
    });
    return () => {
      active = false;
      if (bgTimer !== null) window.clearTimeout(bgTimer);
    };
  }, []);

  const offlineTracksRef = useRef<Track[]>([]);
  useEffect(() => {
    offlineTracksRef.current = offlineTracks;
  }, [offlineTracks]);

  // Revoke blob URLs & release decoders + WebAudio ONLY when the app itself unmounts
  useEffect(() => {
    const directCache = directBlobCacheRef.current;
    const widgetCache = widgetCoverDataCacheRef.current;
    return () => {
      releaseAudioElement(audioRef.current);
      releaseAudioElement(plainAudioRef.current);
      offlineTracksRef.current.forEach((t) => {
        if (t.localObjectUrl?.startsWith('blob:')) URL.revokeObjectURL(t.localObjectUrl);
        if (t.fallbackObjectUrl?.startsWith('blob:')) URL.revokeObjectURL(t.fallbackObjectUrl);
        if (t.coverUrl?.startsWith('blob:')) URL.revokeObjectURL(t.coverUrl);
      });
      if (rehydratedAudioUrlRef.current?.url.startsWith('blob:')) {
        URL.revokeObjectURL(rehydratedAudioUrlRef.current.url);
        rehydratedAudioUrlRef.current = null;
      }
      if (preResolvedNextRef.current?.url.startsWith('blob:')) {
        URL.revokeObjectURL(preResolvedNextRef.current.url);
        preResolvedNextRef.current = null;
      }
      directCache.forEach((url) => {
        if (url.startsWith('blob:')) URL.revokeObjectURL(url);
      });
      directCache.clear();
      widgetCache.clear();
      if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
        audioCtxRef.current.close().catch(() => {});
      }
    };
  }, [releaseAudioElement]);

  // Fetch initial track catalog (with immediate local cache hydration + 6s network timeout)
  const fetchTracks = useCallback(async () => {
    setLoadingTracks(true);
    setTracksError('');

    const cachedDirect = loadCachedDirectB2Tracks();
    if (cachedDirect.length > 0) {
      setTracks((prev) => (prev.length > 0 ? prev : cachedDirect));
      setCurrentTrackId((prev) => prev || cachedDirect[0].id);
    }

    const serverBase = getServerBaseUrl();
    if (isCapacitorNative() && !serverBase) {
      const directCreds = loadDirectB2Credentials();
      if (cachedDirect.length > 0) {
        setLoadingTracks(false);
        return;
      }
      if (directCreds) {
        try {
          const synced = await directB2SyncTracks(directCreds);
          setTracks(synced.tracks);
          setB2Status(synced.b2Status);
          if (synced.tracks.length > 0) {
            setCurrentTrackId((prev) => prev || synced.tracks[0].id);
          }
        } catch {
          // Non-fatal in standalone offline APK mode
        }
      } else {
        setTracks([]);
      }
      setLoadingTracks(false);
      return;
    }

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      if (cachedDirect.length > 0) {
        const nextCached = applyTrackMetaOverrides(cachedDirect);
        setTracks(nextCached);
        setCurrentTrackId((prev) => prev || nextCached[0].id);
      }
      setLoadingTracks(false);
      return;
    }

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 3500);
    try {
      const res = await fetch(resolveApiUrl('/api/tracks'), { signal: controller.signal });
      const data = await readJsonResponse<{ tracks?: Track[]; b2Status?: B2ConfigStatus; error?: string }>(res);
      if (!res.ok) {
        throw new Error(data.error || 'Không thể tải danh sách nhạc.');
      }
      const rawList = Array.isArray(data.tracks) ? data.tracks : [];
      const list = applyTrackMetaOverrides(rawList);
      setTracks(list);
      if (data.b2Status) setB2Status(data.b2Status);
      if (list.length > 0) {
        setCurrentTrackId((prev) => (prev && list.some((t) => t.id === prev) ? prev : list[0].id));
      }
    } catch (err) {
      // Fallback to client-side Direct B2 cache if server is offline or slow
      const directCreds = loadDirectB2Credentials();
      if (cachedDirect.length > 0) {
        const nextCached = applyTrackMetaOverrides(cachedDirect);
        setTracks(nextCached);
        setCurrentTrackId((prev) => prev || nextCached[0].id);
      } else if (directCreds) {
        try {
          const synced = await directB2SyncTracks(directCreds);
          const nextSynced = applyTrackMetaOverrides(synced.tracks);
          setTracks(nextSynced);
          setB2Status(synced.b2Status);
          if (nextSynced.length > 0) {
            setCurrentTrackId((prev) => prev || nextSynced[0].id);
          }
        } catch {
          setTracksError(err instanceof Error ? err.message : 'Không thể kết nối máy chủ nhạc.');
        }
      } else {
        setTracksError(err instanceof Error ? err.message : 'Không thể kết nối máy chủ nhạc.');
      }
    } finally {
      window.clearTimeout(timeoutId);
      setLoadingTracks(false);
    }
  }, []);

  useEffect(() => {
    fetchTracks();
  }, [fetchTracks]);

  const currentTrack = useMemo(
    () => allTracks.find((t) => t.id === currentTrackId) || allTracks[0] || null,
    [allTracks, currentTrackId]
  );
  const currentTrackRef = useRef(currentTrack);
  currentTrackRef.current = currentTrack;

  const attachLyricsToTrack = useCallback((trackId: string, lyricsText?: string) => {
    const clean = lyricsText?.trim() ? lyricsText : undefined;
    const patch = (list: Track[]) =>
      list.map((t) => (t.id === trackId ? { ...t, lyrics: clean } : t));
    setTracks(patch);
    setOfflineTracks(patch);
    setRemoteTracks(patch);
  }, []);

  // Auto-load saved .lrc from thư mục tnhac if current track has no lyrics yet
  useEffect(() => {
    setLyricsSearchState({ searching: false });
    if (!currentTrack || currentTrack.lyrics?.trim()) return;
    let active = true;
    loadLrcFromTnhacStorage(currentTrack).then((found) => {
      if (!active || !found) return;
      attachLyricsToTrack(currentTrack.id, found);
    });
    return () => {
      active = false;
    };
  }, [currentTrack?.id, attachLyricsToTrack]);

  const handleSearchLyricsOnline = useCallback(
    async (overrideQuery?: { title: string; artist: string }) => {
      if (!currentTrack) return;
      setLyricsSearchState({ searching: true });
      try {
        const result = await searchOnlineLyrics({
          title: overrideQuery?.title?.trim() || currentTrack.title,
          artist:
            overrideQuery !== undefined ? overrideQuery.artist.trim() : currentTrack.artist,
          duration: duration || currentTrack.duration,
          fileName: currentTrack.fileName,
        });
        await saveLrcToTnhacStorage(currentTrack, result.lyrics);
        attachLyricsToTrack(currentTrack.id, result.lyrics);
        setLyricsSearchState({ searching: false });
      } catch (err) {
        setLyricsSearchState({
          searching: false,
          error:
            err instanceof Error
              ? err.message
              : 'Không tìm thấy lời bài hát online.',
        });
      }
    },
    [attachLyricsToTrack, currentTrack, duration]
  );

  const handleUpdateTrackLyrics = useCallback(
    async (newLyrics: string) => {
      if (!currentTrack) return;
      const cleaned = newLyrics.trim();
      if (!cleaned) return;
      await saveLrcToTnhacStorage(currentTrack, cleaned);
      attachLyricsToTrack(currentTrack.id, cleaned);
      setLyricsSearchState({ searching: false });
    },
    [attachLyricsToTrack, currentTrack]
  );

  const handleDeleteTrackLyrics = useCallback(async () => {
    if (!currentTrack) return;
    await deleteLrcFromTnhacStorage(currentTrack);
    attachLyricsToTrack(currentTrack.id, undefined);
    setLyricsSearchState({ searching: false });
  }, [attachLyricsToTrack, currentTrack]);

  const handleSaveTrackMetadata = useCallback(
    async (targetTrack: Track, payload: TrackMetadataSavePayload) => {
      let resolvedCoverUrl = targetTrack.coverUrl;
      if (payload.coverChanged) {
        if (payload.coverBlob) {
          resolvedCoverUrl = URL.createObjectURL(payload.coverBlob);
        } else {
          resolvedCoverUrl = payload.coverUrl || undefined;
        }
        if (
          targetTrack.coverUrl?.startsWith('blob:') &&
          targetTrack.coverUrl !== resolvedCoverUrl
        ) {
          URL.revokeObjectURL(targetTrack.coverUrl);
        }
      }

      const nowIso = new Date().toISOString();
      const patchList = (list: Track[]) =>
        list.map((t) =>
          t.id === targetTrack.id
            ? {
                ...t,
                title: payload.title,
                artist: payload.artist,
                album: payload.album,
                coverUrl: resolvedCoverUrl,
                updatedAt: nowIso,
              }
            : t
        );

      setTracks(patchList);
      setOfflineTracks(patchList);
      setRemoteTracks(patchList);

      if (targetTrack.source === 'offline') {
        await updateOfflineTrackMetadataInIdb(targetTrack.id, {
          title: payload.title,
          artist: payload.artist,
          album: payload.album,
          ...(payload.coverChanged
            ? {
                coverBlob: payload.coverBlob,
                coverUrl: payload.coverUrl ?? null,
              }
            : {}),
        });
      } else {
        saveTrackMetaOverride(targetTrack.id, {
          title: payload.title,
          artist: payload.artist,
          album: payload.album,
          ...(payload.coverChanged
            ? { coverUrl: payload.coverUrl ?? null }
            : {}),
        });

        if (adminToken) {
          try {
            await fetch(resolveApiUrl(`/api/tracks/${encodeURIComponent(targetTrack.id)}`), {
              method: 'PATCH',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${adminToken}`,
              },
              body: JSON.stringify({
                title: payload.title,
                artist: payload.artist,
                album: payload.album,
                ...(payload.coverChanged
                  ? { coverUrl: payload.coverUrl ?? '' }
                  : {}),
              }),
            });
          } catch {
            // Local state and override already saved
          }
        }
      }
    },
    [adminToken]
  );

  // Library filter (Nhạc Online tab)
  const filteredLibraryTracks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allTracks.filter((t) => {
      if (librarySourceTab === 'online' && t.source === 'offline') return false;
      if (librarySourceTab === 'offline' && t.source !== 'offline') return false;
      if (!matchesFormatFilter(t, formatFilter)) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q) ||
        t.album.toLowerCase().includes(q)
      );
    });
  }, [allTracks, searchQuery, librarySourceTab, formatFilter]);

  const effectivePlayCounts = offlineSortBy === 'mostPlayed' ? playCounts : EMPTY_PLAY_COUNTS;

  const filteredOfflineTracks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = offlineTracks.filter((t) => {
      if (offlineFormatFilter !== 'all' && !matchesFormatFilter(t, offlineFormatFilter)) {
        return false;
      }
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q) ||
        t.album.toLowerCase().includes(q) ||
        (t.folderName || '').toLowerCase().includes(q)
      );
    });

    if (offlineSortBy === 'mostPlayed') {
      return [...filtered].sort((a, b) => {
        const diff = (effectivePlayCounts[b.id] || 0) - (effectivePlayCounts[a.id] || 0);
        if (diff !== 0) return diff;
        const nameCmp = VI_COLLATOR.compare(a.title, b.title);
        if (nameCmp !== 0) return nameCmp;
        return VI_COLLATOR.compare(a.artist, b.artist);
      });
    }

    return [...filtered].sort((a, b) => {
      const nameCmp = VI_COLLATOR.compare(a.title, b.title);
      if (nameCmp !== 0) return nameCmp;
      return VI_COLLATOR.compare(a.artist, b.artist);
    });
  }, [offlineTracks, searchQuery, offlineFormatFilter, offlineSortBy, effectivePlayCounts]);

  const playbackQueue = useMemo(() => {
    const hasOfflineSearch = searchQuery.trim().length > 0;
    const hasOfflineFilter = offlineFormatFilter !== 'all' || hasOfflineSearch;
    const hasLibraryFilter = formatFilter !== 'all' || hasOfflineSearch;
    if (playbackScope === 'folder' && playbackFolder) {
      const folderTracks = filteredOfflineTracks.filter(
        (t) => resolveTrackFolderName(t) === playbackFolder
      );
      if (folderTracks.length > 0 || hasOfflineFilter) return folderTracks;
    }
    if (playbackScope === 'offline' || playbackScope === 'folder') {
      if (hasOfflineFilter) return filteredOfflineTracks;
      if (filteredOfflineTracks.length > 0) return filteredOfflineTracks;
      if (offlineTracks.length > 0) return offlineTracks;
      return allTracks;
    }
    if (playbackScope === 'library') {
      if (hasLibraryFilter || filteredLibraryTracks.length > 0) return filteredLibraryTracks;
      return allTracks;
    }
    return allTracks;
  }, [
    allTracks,
    filteredLibraryTracks,
    filteredOfflineTracks,
    formatFilter,
    offlineFormatFilter,
    offlineTracks,
    playbackFolder,
    playbackScope,
    searchQuery,
  ]);

  const currentAudioBadge = useMemo(
    () =>
      currentTrack
        ? {
            isHiRes: isHiResAudio(currentTrack),
            isLossless: isLosslessAudio(currentTrack),
            format: currentTrack.format,
            specText: formatBitAndKhz(currentTrack) || undefined,
          }
        : null,
    [currentTrack]
  );

  const needsAudioGraph = useCallback(() => {
    return (
      eqPresetRef.current !== 'flat' ||
      (activeTabRef.current === 'player' &&
        (visualizerModeRef.current === 'bars' ||
          visualizerModeRef.current === 'wave' ||
          visualizerModeRef.current === 'disc'))
    );
  }, []);

  const ensureAudioGraph = useCallback((allowDuringRestore = false) => {
    const audioEl = audioRef.current;
    if (!audioEl || (useCorsFallbackRef.current && !allowDuringRestore)) return;

    if (!audioCtxRef.current) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      let ctx: AudioContext;
      try {
        ctx = new AudioCtx({ latencyHint: 'playback' });
      } catch {
        ctx = new AudioCtx();
      }
      const source = ctx.createMediaElementSource(audioEl);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0.76;

      const filters = EQ_FREQUENCIES.map((freq, idx) => {
        const filter = ctx.createBiquadFilter();
        filter.type =
          idx === 0 ? 'lowshelf' : idx === EQ_FREQUENCIES.length - 1 ? 'highshelf' : 'peaking';
        filter.frequency.value = freq;
        filter.Q.value = 1.1;
        filter.gain.value = EQ_PRESETS[eqPresetRef.current].gains[idx] || 0;
        return filter;
      });

      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -1.5;
      limiter.knee.value = 6;
      limiter.ratio.value = 4;
      limiter.attack.value = 0.003;
      limiter.release.value = 0.08;

      let prevNode: AudioNode = source;
      for (const f of filters) {
        prevNode.connect(f);
        prevNode = f;
      }
      prevNode.connect(limiter);
      limiter.connect(analyser);
      analyser.connect(ctx.destination);

      audioCtxRef.current = ctx;
      sourceNodeRef.current = source;
      eqNodesRef.current = filters;
      analyserRef.current = analyser;
      setAnalyserState(analyser);
    } else if (!analyserRef.current) {
      // Keep analyserState synced if context already exists
    } else {
      setAnalyserState((prev) => prev || analyserRef.current);
    }

    if (audioCtxRef.current && audioCtxRef.current.state !== 'running') {
      audioCtxRef.current.resume().catch(() => {});
    }
  }, []);

  useEffect(() => {
    if (isPlaying && !useCorsFallback) {
      if (audioCtxRef.current) {
        if (audioCtxRef.current.state !== 'running') {
          audioCtxRef.current.resume().catch(() => {});
        }
        return;
      }
      if (!needsAudioGraph()) return;
      const timer = window.setTimeout(() => {
        if (isPlayingRef.current && !useCorsFallbackRef.current && needsAudioGraph()) {
          ensureAudioGraph();
        }
      }, 65);
      return () => window.clearTimeout(timer);
    }

    if (!isPlaying && audioCtxRef.current?.state === 'running') {
      const idleTimer = window.setTimeout(() => {
        if (!isPlayingRef.current && audioCtxRef.current?.state === 'running') {
          audioCtxRef.current.suspend().catch(() => {});
        }
      }, 900);
      return () => window.clearTimeout(idleTimer);
    }
  }, [isPlaying, useCorsFallback, eqPreset, visualizerMode, activeTab, ensureAudioGraph, needsAudioGraph]);

  useEffect(() => {
    const gains = EQ_PRESETS[eqPreset].gains;
    eqNodesRef.current.forEach((node, idx) => {
      node.gain.value = gains[idx] ?? 0;
    });
  }, [eqPreset]);

  useEffect(() => {
    const effectiveElVol = isCapacitorNative() ? 1 : volume;
    if (audioRef.current) {
      audioRef.current.volume = effectiveElVol;
      audioRef.current.muted = muted;
    }
    if (plainAudioRef.current) {
      plainAudioRef.current.volume = effectiveElVol;
      plainAudioRef.current.muted = muted;
    }
  }, [volume, muted]);

  const applyNativeVolumeStatus = useCallback((info: SystemVolumeInfo | null, force = false) => {
    if (!info) return;
    setSystemVolumeInfo(info);
    if (!force && isAdjustingVolumeRef.current) return;
    const isNowMuted = Boolean(info.isMuted) || info.currentStep <= (info.minStep ?? 0);
    setVolume(info.volume);
    if (info.volume > 0 && !isNowMuted) {
      preMuteVolumeRef.current = info.volume;
    }
    setMuted(isNowMuted);
  }, []);

  useEffect(() => {
    if (!isCapacitorNative()) return;
    let active = true;
    getNativeSystemVolume().then((info) => {
      if (active) applyNativeVolumeStatus(info, true);
    });
    let cleanupListener = () => {};
    addNativeVolumeChangeListener((info) => {
      if (active) applyNativeVolumeStatus(info);
    }).then((fn) => {
      cleanupListener = fn;
    });
    const handleVisibilityRefresh = () => {
      if (!document.hidden) {
        getNativeSystemVolume().then((info) => {
          if (active) applyNativeVolumeStatus(info, true);
        });
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityRefresh);
    return () => {
      active = false;
      cleanupListener();
      document.removeEventListener('visibilitychange', handleVisibilityRefresh);
    };
  }, [applyNativeVolumeStatus]);

  useEffect(() => {
    if (!showVolumePopover || !isCapacitorNative()) return;
    getNativeSystemVolume().then((info) => applyNativeVolumeStatus(info, false));
    const timer = window.setInterval(() => {
      if (!isAdjustingVolumeRef.current) {
        getNativeSystemVolume().then((info) => applyNativeVolumeStatus(info, false));
      }
    }, 700);
    return () => window.clearInterval(timer);
  }, [showVolumePopover, applyNativeVolumeStatus]);

  useEffect(() => {
    return () => {
      if (volumeCloseTimerRef.current) {
        window.clearTimeout(volumeCloseTimerRef.current);
      }
    };
  }, []);

  const cancelVolumeCloseTimer = useCallback(() => {
    if (volumeCloseTimerRef.current) {
      window.clearTimeout(volumeCloseTimerRef.current);
      volumeCloseTimerRef.current = null;
    }
  }, []);

  const scheduleCloseVolumePopover = useCallback(
    (delayMs = 240) => {
      cancelVolumeCloseTimer();
      volumeCloseTimerRef.current = window.setTimeout(() => {
        setShowVolumePopover(false);
        volumeCloseTimerRef.current = null;
      }, delayMs);
    },
    [cancelVolumeCloseTimer]
  );

  const handleVolumeSliderStart = useCallback(() => {
    isAdjustingVolumeRef.current = true;
    cancelVolumeCloseTimer();
  }, [cancelVolumeCloseTimer]);

  const handleVolumeSliderChange = useCallback(
    (nextVol: number) => {
      cancelVolumeCloseTimer();
      const clamped = Math.max(0, Math.min(1, nextVol));
      setVolume(clamped);
      if (clamped > 0) {
        preMuteVolumeRef.current = clamped;
        setMuted(false);
      } else {
        setMuted(true);
      }
      if (isCapacitorNative()) {
        const now = Date.now();
        if (now - lastNativeVolumePushRef.current >= 45) {
          lastNativeVolumePushRef.current = now;
          setNativeSystemVolume(clamped, false).then((info) => {
            if (info) setSystemVolumeInfo(info);
          });
        }
      }
    },
    [cancelVolumeCloseTimer]
  );

  const handleVolumeSliderCommit = useCallback(
    (finalVol: number) => {
      isAdjustingVolumeRef.current = false;
      const clamped = Math.max(0, Math.min(1, finalVol));
      setVolume(clamped);
      if (clamped > 0) {
        preMuteVolumeRef.current = clamped;
        setMuted(false);
      } else {
        setMuted(true);
      }
      if (isCapacitorNative()) {
        setNativeSystemVolume(clamped, true).then((info) => {
          if (info) applyNativeVolumeStatus(info, true);
        });
      }
      scheduleCloseVolumePopover(240);
    },
    [applyNativeVolumeStatus, scheduleCloseVolumePopover]
  );

  const handleToggleMute = useCallback(() => {
    isAdjustingVolumeRef.current = false;
    if (muted || volume === 0) {
      const restoreVol = preMuteVolumeRef.current > 0.02 ? preMuteVolumeRef.current : 0.75;
      setMuted(false);
      setVolume(restoreVol);
      if (isCapacitorNative()) {
        setNativeSystemVolume(restoreVol, true).then((info) => {
          if (info) applyNativeVolumeStatus(info, true);
        });
      }
    } else {
      preMuteVolumeRef.current = volume;
      setMuted(true);
      if (isCapacitorNative()) {
        setNativeSystemVolume(0, true).then((info) => {
          if (info) applyNativeVolumeStatus(info, true);
        });
      }
    }
    scheduleCloseVolumePopover(240);
  }, [applyNativeVolumeStatus, muted, scheduleCloseVolumePopover, volume]);

  const registerRehydratedAudioUrl = useCallback((trackId: string, freshUrl: string) => {
    const prev = rehydratedAudioUrlRef.current;
    if (prev && prev.url !== freshUrl && prev.url.startsWith('blob:')) {
      const oldUrl = prev.url;
      window.setTimeout(() => {
        URL.revokeObjectURL(oldUrl);
      }, 350);
    }
    rehydratedAudioUrlRef.current = { trackId, url: freshUrl };
    return freshUrl;
  }, []);

  const cacheDirectAudioBlobUrl = useCallback((trackId: string, blobUrl: string) => {
    const cache = directBlobCacheRef.current;
    const existing = cache.get(trackId);
    if (existing && existing !== blobUrl && existing.startsWith('blob:')) {
      URL.revokeObjectURL(existing);
    }
    cache.delete(trackId);
    cache.set(trackId, blobUrl);
    while (cache.size > 2) {
      const oldestKey = cache.keys().next().value;
      if (!oldestKey) break;
      const oldestUrl = cache.get(oldestKey);
      cache.delete(oldestKey);
      if (oldestUrl?.startsWith('blob:')) {
        URL.revokeObjectURL(oldestUrl);
      }
    }
  }, []);

  const getTrackAudioUrl = useCallback((track: Track): string => {
    if (track.remoteStreamUrl) return track.remoteStreamUrl;
    if (track.source === 'offline') {
      if (rehydratedAudioUrlRef.current?.trackId === track.id) {
        return rehydratedAudioUrlRef.current.url;
      }
      return track.localObjectUrl || track.fallbackObjectUrl || track.lanStreamUrl || '';
    }
    const cachedDirect = directBlobCacheRef.current.get(track.id);
    if (cachedDirect) return cachedDirect;
    return resolveApiUrl(`/api/tracks/${encodeURIComponent(track.id)}/stream`);
  }, []);

  const resolvePlayableStreamUrl = useCallback(
    async (track: Track): Promise<string> => {
      const direct = getTrackAudioUrl(track);
      if (direct) return direct;
      if (track.source === 'offline') {
        const blob = await getOfflineTrackBlob(track);
        if (blob) {
          const freshUrl = URL.createObjectURL(blob);
          return registerRehydratedAudioUrl(track.id, freshUrl);
        }
      }
      return '';
    },
    [getTrackAudioUrl, registerRehydratedAudioUrl]
  );

  // Multi-Device Sync & Wi-Fi P2P Audio Hooks
  const signalSenderRef = useRef<(to: string, type: string, data: unknown) => void>(() => {});
  const tunnelSenderRef = useRef<(to: string, payload: unknown) => boolean>(() => false);

  const p2p = useWifiP2pAudio({
    offlineTracks,
    sendSignal: (to, type, data) => signalSenderRef.current(to, type, data),
    sendTunnel: (to, payload) => tunnelSenderRef.current(to, payload),
  });

  const syncApplyPendingRef = useRef<number>(0);

  const handleRemoteSyncState = useCallback(
    async (state: RoomPlaybackState, action: string, serverTime: number) => {
      const targetTrack = state.track;
      const estimatedNow = Date.now();
      const ageSec = state.isPlaying ? Math.max(0, (estimatedNow - serverTime) / 1000) : 0;
      const desiredTime = Math.max(0, state.currentTime + (action === 'pause' ? 0 : ageSec));

      suppressingSyncBroadcastRef.current = true;
      try {
        if (targetTrack) {
          let resolvedUrl = targetTrack.remoteStreamUrl;
          if (
            targetTrack.source === 'offline' &&
            !resolvedUrl &&
            targetTrack.hostClientId
          ) {
            const applySeq = ++syncApplyPendingRef.current;
            try {
              resolvedUrl = await p2p.requestOfflineTrackFromPeer(
                targetTrack,
                targetTrack.hostClientId
              );
            } catch (err) {
              setAudioError(
                err instanceof Error
                  ? err.message
                  : 'Không thể lấy tệp nhạc offline qua Wi-Fi.'
              );
              return;
            }
            if (applySeq !== syncApplyPendingRef.current) return;
          }

          const enrichedTrack: Track = {
            ...targetTrack,
            remoteStreamUrl: resolvedUrl,
          };

          setRemoteTracks((prev) => {
            const idx = prev.findIndex((t) => t.id === enrichedTrack.id);
            if (idx >= 0) {
              const copy = [...prev];
              copy[idx] = enrichedTrack;
              return copy;
            }
            return [enrichedTrack, ...prev];
          });
          setCurrentTrackId(enrichedTrack.id);

          const activeEl = getActiveAudioEl();
          if (activeEl) {
            const streamUrl = getTrackAudioUrl(enrichedTrack);
            if (streamUrl && activeEl.src !== streamUrl && !activeEl.src.endsWith(streamUrl)) {
              activeEl.src = streamUrl;
            }
            if (Math.abs(activeEl.currentTime - desiredTime) > 0.65) {
              activeEl.currentTime = desiredTime;
              setCurrentTime(desiredTime);
            }
            if (state.isPlaying) {
              activeEl
                .play()
                .then(() => {
                  setAudioError('');
                  setIsPlaying(true);
                })
                .catch(() => setIsPlaying(false));
            } else {
              activeEl.pause();
              setIsPlaying(false);
            }
          }
        } else {
          const activeEl = getActiveAudioEl();
          if (activeEl) {
            if (state.isPlaying) {
              activeEl.play().then(() => setIsPlaying(true)).catch(() => {});
            } else {
              activeEl.pause();
              setIsPlaying(false);
            }
          }
        }
      } finally {
        window.setTimeout(() => {
          suppressingSyncBroadcastRef.current = false;
        }, 120);
      }
    },
    [getActiveAudioEl, getTrackAudioUrl, p2p]
  );

  const sync = useMultiDeviceSync({
    onRemoteState: handleRemoteSyncState,
    onSignal: (from, type, data) => p2p.handleSignal(from, type, data),
    onTunnel: (from, payload) => p2p.handleTunnelMessage(from, payload),
  });

  signalSenderRef.current = sync.sendSignal;
  tunnelSenderRef.current = sync.sendTunnel;

  const handleCastTrackEndedRef = useRef<() => void>(() => {});
  const chromecast = useChromecast({
    onTrackEnded: () => handleCastTrackEndedRef.current(),
  });

  // Periodic time_sync broadcast when Host is playing
  useEffect(() => {
    if (!sync.connected || sync.role !== 'host' || !isPlaying) return;
    const timer = window.setInterval(() => {
      const el = getActiveAudioEl();
      if (!el || el.paused) return;
      sync.broadcastCommand('time_sync', {
        track: currentTrack,
        currentTime: el.currentTime,
        isPlaying: true,
      });
    }, 5000);
    return () => window.clearInterval(timer);
  }, [sync, isPlaying, currentTrack, getActiveAudioEl]);

  // Automatic playback error diagnosis & recovery (CORS fallback, B2 cap JSON error, Direct B2, LAN->WebRTC->WS-tunnel fallback)
  const diagnoseAndHandleAudioFailure = useCallback(
    async (failedEl: HTMLAudioElement, isPlainElement: boolean, targetTrackOverride?: Track | null) => {
      const targetTrack = targetTrackOverride ?? currentTrack;
      if (!targetTrack) {
        setIsPlaying(false);
        return;
      }

      const existingFlight = diagnoseInFlightRef.current.get(targetTrack.id);
      if (existingFlight) {
        return existingFlight;
      }

      const attemptSnapshot = playAttemptIdRef.current;

      const runDiagnosis = async () => {
        const isStaleAttempt = () => playAttemptIdRef.current !== attemptSnapshot;

        const playOnPlainFallback = async (url: string, trackId = targetTrack.id): Promise<boolean> => {
          if (!plainAudioRef.current || isStaleAttempt()) return false;
          const prevFallback = useCorsFallbackRef.current;
          const prevReason = plainFallbackReasonRef.current;
          try {
            plainFallbackReasonRef.current = 'cors';
            setUseCorsFallback(true);
            useCorsFallbackRef.current = true;
            if (audioRef.current && audioRef.current !== plainAudioRef.current) {
              releaseAudioElement(audioRef.current);
            }
            plainAudioRef.current.preload = 'auto';
            plainAudioRef.current.dataset.trackId = trackId;
            plainAudioRef.current.src = url;
            plainAudioRef.current.volume = isCapacitorNative() ? 1 : volume;
            plainAudioRef.current.muted = muted;
            await plainAudioRef.current.play();
            if (isStaleAttempt()) return true;
            setAudioError('');
            setIsPlaying(true);
            return true;
          } catch {
            if (!isStaleAttempt()) {
              plainFallbackReasonRef.current = prevReason;
              setUseCorsFallback(prevFallback);
              useCorsFallbackRef.current = prevFallback;
              releaseAudioElement(plainAudioRef.current);
            }
            return false;
          }
        };

        const tryPlayUrlOnElements = async (url: string, trackId = targetTrack.id): Promise<boolean> => {
          if (!url || isStaleAttempt()) return false;
          if (!isPlainElement && audioRef.current && !(typeof document !== 'undefined' && document.hidden)) {
            const primaryEl = audioRef.current;
            try {
              plainFallbackReasonRef.current = 'none';
              setUseCorsFallback(false);
              useCorsFallbackRef.current = false;
              releaseAudioElement(plainAudioRef.current);
              primaryEl.preload = 'auto';
              primaryEl.dataset.trackId = trackId;
              primaryEl.src = url;
              primaryEl.volume = isCapacitorNative() ? 1 : volume;
              primaryEl.muted = muted;
              await primaryEl.play();
              if (isStaleAttempt()) return true;
              setAudioError('');
              setIsPlaying(true);
              return true;
            } catch {
              // Fall through to plainAudioRef
            }
          }
          return playOnPlainFallback(url, trackId);
        };

        const probePlayableBlobUrl = (url: string, mime: string): Promise<boolean> =>
          new Promise((resolve) => {
            if (isStaleAttempt() || typeof document === 'undefined') {
              resolve(false);
              return;
            }
            const probe = document.createElement('audio');
            if (mime && probe.canPlayType(mime) === '') {
              resolve(false);
              return;
            }
            let settled = false;
            const finish = (ok: boolean) => {
              if (settled) return;
              settled = true;
              window.clearTimeout(timer);
              probe.onloadedmetadata = null;
              probe.oncanplay = null;
              probe.onerror = null;
              probe.removeAttribute('src');
              probe.load();
              resolve(ok);
            };
            const timer = window.setTimeout(() => finish(false), 2500);
            probe.preload = 'metadata';
            probe.onloadedmetadata = () => finish(true);
            probe.oncanplay = () => finish(true);
            probe.onerror = () => finish(false);
            probe.src = url;
          });

        const mp4InspectionState: { current: Mp4InspectionResult | null } = { current: null };

        const tryRecoverBlobPlayback = async (
          blob: Blob,
          trackObj: Track,
          preInspected?: Mp4InspectionResult
        ): Promise<boolean> => {
          if (!blob || blob.size <= 0 || isStaleAttempt()) return false;

          const inspected = preInspected ?? (await inspectMp4Blob(blob));
          mp4InspectionState.current = inspected;
          if (isStaleAttempt()) return false;

          // 1) Unless known ALAC/DRM, test canonical / sniffed / video-container MIME candidates on a detached element first
          if (!inspected.isAlac && !inspected.isDrmProtected) {
            const altMimes = await getAlternativeMimeCandidatesForBlob(blob, trackObj);
            for (const mime of altMimes) {
              if (isStaleAttempt()) return false;
              const remimedBlob = blob.slice(0, blob.size, mime);
              const probeUrl = URL.createObjectURL(remimedBlob);
              const canLoad = await probePlayableBlobUrl(probeUrl, mime);
              if (isStaleAttempt()) {
                URL.revokeObjectURL(probeUrl);
                return false;
              }
              if (canLoad) {
                const remimedUrl = registerRehydratedAudioUrl(trackObj.id, probeUrl);
                if (await tryPlayUrlOnElements(remimedUrl, trackObj.id)) {
                  return true;
                }
              } else {
                URL.revokeObjectURL(probeUrl);
              }
            }
          }

          if (isStaleAttempt()) return false;

          // 2) Pure-TS ALAC-in-M4A -> PCM WAV decoding (preserve native 24-bit when supported, fallback to 16-bit)
          if (
            inspected.isAlac ||
            trackObj.format?.toUpperCase() === 'ALAC'
          ) {
            const wavBlob = await decodeAlacMp4ToWavBlob(blob, isStaleAttempt);
            if (isStaleAttempt()) return false;
            if (wavBlob) {
              const rawWavUrl = URL.createObjectURL(wavBlob);
              const wavUrl = registerRehydratedAudioUrl(trackObj.id, rawWavUrl);
              if (await tryPlayUrlOnElements(wavUrl, trackObj.id)) {
                return true;
              }
              if (isStaleAttempt()) return false;
              const wavBlob16 = await decodeAlacMp4ToWavBlob(blob, isStaleAttempt, {
                force16Bit: true,
              });
              if (isStaleAttempt()) return false;
              if (wavBlob16) {
                const wavUrl16 = registerRehydratedAudioUrl(
                  trackObj.id,
                  URL.createObjectURL(wavBlob16)
                );
                if (await tryPlayUrlOnElements(wavUrl16, trackObj.id)) {
                  return true;
                }
              }
            }
          }

          // 3) OS/Browser AudioContext.decodeAudioData -> PCM WAV fallback (bounded & chunked)
          if (!inspected.isDrmProtected && !inspected.isAlac) {
            const decodedWav = await transcodeBlobViaAudioContextToWav(blob, isStaleAttempt);
            if (isStaleAttempt()) return false;
            if (decodedWav) {
              const decodedUrl = registerRehydratedAudioUrl(
                trackObj.id,
                URL.createObjectURL(decodedWav)
              );
              if (await tryPlayUrlOnElements(decodedUrl, trackObj.id)) {
                return true;
              }
            }
          }

          return false;
        };

        // 1. Offline track streamed from Host over LAN HTTP failed -> fallback to WebRTC / WS tunnel
        if (
          targetTrack.source === 'offline' &&
          targetTrack.hostClientId &&
          targetTrack.remoteStreamUrl &&
          !targetTrack.remoteStreamUrl.startsWith('blob:')
        ) {
          try {
            const fallbackUrl = await p2p.requestOfflineTrackFromPeer(
              targetTrack,
              targetTrack.hostClientId,
              true
            );
            if (isStaleAttempt()) return;
            setRemoteTracks((prev) =>
              prev.map((t) => (t.id === targetTrack.id ? { ...t, remoteStreamUrl: fallbackUrl } : t))
            );
            failedEl.dataset.trackId = targetTrack.id;
            failedEl.src = fallbackUrl;
            await failedEl.play();
            setAudioError('');
            setIsPlaying(true);
            return;
          } catch (err) {
            if (isStaleAttempt()) return;
            setIsPlaying(false);
            setAudioError(
              err instanceof Error
                ? err.message
                : 'Không thể giải mã hoặc nhận tệp nhạc offline qua Wi-Fi.'
            );
            return;
          }
        }

        // 1b. Local offline track recovery: plain <audio>, fallbackObjectUrl, lanStreamUrl, fresh IDB blob + ALAC/MIME recovery, or auto-refresh native proxy
        if (targetTrack.source === 'offline') {
          if (!isPlainElement) {
            const currentUrl = getTrackAudioUrl(targetTrack);
            if (currentUrl && (await playOnPlainFallback(currentUrl))) {
              return;
            }
          }

          if (isStaleAttempt()) return;
          const candidates: string[] = [];
          if (targetTrack.fallbackObjectUrl) candidates.push(targetTrack.fallbackObjectUrl);
          if (targetTrack.lanStreamUrl) candidates.push(targetTrack.lanStreamUrl);
          for (const candidateUrl of candidates) {
            if (failedEl.src === candidateUrl) continue;
            if (await tryPlayUrlOnElements(candidateUrl, targetTrack.id)) {
              return;
            }
          }

          if (isStaleAttempt()) return;
          let resolvedReadableBlob = false;
          // Rehydrate fresh MIME-normalized blob URL from IndexedDB or local proxy & run container/ALAC recovery
          try {
            const blob = await getOfflineTrackBlob(targetTrack);
            if (isStaleAttempt()) return;
            if (blob && blob.size > 0) {
              resolvedReadableBlob = true;
              const preInspected = await inspectMp4Blob(blob);
              if (isStaleAttempt()) return;
              if (!preInspected.isAlac && !preInspected.isDrmProtected) {
                const freshUrl = registerRehydratedAudioUrl(
                  targetTrack.id,
                  URL.createObjectURL(blob)
                );
                if (await tryPlayUrlOnElements(freshUrl, targetTrack.id)) {
                  return;
                }
              }
              if (await tryRecoverBlobPlayback(blob, targetTrack, preInspected)) {
                return;
              }
            }
          } catch {
            // Continue to native/library auto-refresh fallback
          }

          if (isStaleAttempt()) return;
          // Only re-scan library when file bytes could not be read (stale handle/404/expired URI)
          if (!resolvedReadableBlob) {
            try {
              const refreshed = await refreshOfflineTracksLibrary();
              if (isStaleAttempt()) return;
              if (refreshed.tracks.length > 0) {
                const matched =
                  refreshed.tracks.find((t) => t.id === targetTrack.id) ||
                  refreshed.tracks.find(
                    (t) =>
                      t.fileName === targetTrack.fileName &&
                      (!targetTrack.fileSize || t.fileSize === targetTrack.fileSize)
                  ) ||
                  refreshed.tracks.find((t) => t.fileName === targetTrack.fileName);

                if (refreshed.replacedAll) {
                  setOfflineTracks((prev) => {
                    const prevLyrics = new Map(
                      prev.filter((t) => t.lyrics).map((t) => [`${t.fileName}:${t.fileSize}`, t.lyrics])
                    );
                    return refreshed.tracks.map((t) => {
                      const cachedLyrics = prevLyrics.get(`${t.fileName}:${t.fileSize}`);
                      return cachedLyrics && !t.lyrics ? { ...t, lyrics: cachedLyrics } : t;
                    });
                  });
                }

                if (matched) {
                  const activeFlight = diagnoseInFlightRef.current.get(targetTrack.id);
                  if (matched.id !== targetTrack.id) {
                    if (activeFlight) diagnoseInFlightRef.current.set(matched.id, activeFlight);
                    setCurrentTrackId(matched.id);
                  }
                  try {
                    const retryUrls = [
                      matched.localObjectUrl,
                      matched.fallbackObjectUrl,
                      matched.lanStreamUrl,
                    ].filter((u): u is string => Boolean(u && u.trim()));

                    for (const retryUrl of retryUrls) {
                      if (await tryPlayUrlOnElements(retryUrl, matched.id)) {
                        return;
                      }
                    }

                    const matchedBlob = await getOfflineTrackBlob(matched);
                    if (isStaleAttempt()) return;
                    if (matchedBlob) {
                      const freshMatchedUrl = registerRehydratedAudioUrl(
                        matched.id,
                        URL.createObjectURL(matchedBlob)
                      );
                      if (await tryPlayUrlOnElements(freshMatchedUrl, matched.id)) {
                        return;
                      }
                      if (await tryRecoverBlobPlayback(matchedBlob, matched)) {
                        return;
                      }
                    }
                  } finally {
                    if (matched.id !== targetTrack.id) {
                      diagnoseInFlightRef.current.delete(matched.id);
                    }
                  }
                }
              }
            } catch {
              // Continue to error display
            }
          }

          if (isStaleAttempt()) return;
          setIsPlaying(false);
          const offlineCode = failedEl.error?.code;
          const displayName = targetTrack.fileName || targetTrack.title;
          const lastMp4Inspection = mp4InspectionState.current;
          let detailMessage = `Không thể phát tệp nhạc offline "${displayName}"${offlineCode ? ` (code=${offlineCode})` : ''}. Hãy thử bấm "Quét nhạc" lại.`;
          if (lastMp4Inspection?.isDrmProtected) {
            detailMessage = `Tệp "${displayName}" có khóa bản quyền DRM nên không thể phát ngoại tuyến.`;
          } else if (lastMp4Inspection?.codecTag === 'ac-3' || lastMp4Inspection?.codecTag === 'ec-3') {
            detailMessage = `Tệp "${displayName}" dùng âm thanh Dolby (${lastMp4Inspection.codecTag.toUpperCase()}) chưa được trình phát hỗ trợ.`;
          } else if (lastMp4Inspection?.isAlac) {
            detailMessage = `Không thể giải mã tệp ALAC "${displayName}" (có thể tệp bị lỗi hoặc quá lớn).`;
          }
          setAudioError(detailMessage);
          return;
        }

        // 2. Online B2 / server stream: try Direct B2 blob fallback if configured
        if (targetTrack.source === 'b2') {
          const directCreds = loadDirectB2Credentials();
          if (directCreds && !directBlobCacheRef.current.has(targetTrack.id)) {
            try {
              const blobUrl = await directB2FetchAudioBlobUrl(directCreds, targetTrack);
              cacheDirectAudioBlobUrl(targetTrack.id, blobUrl);
              failedEl.dataset.trackId = targetTrack.id;
              failedEl.src = blobUrl;
              await failedEl.play();
              setAudioError('');
              setIsPlaying(true);
              return;
            } catch {
              // continue to server diagnostics
            }
          }
        }

        // 3. CORS-free plain <audio> fallback when crossOrigin="anonymous" or background AudioContext blocks playback
        if (!isPlainElement && plainAudioRef.current) {
          try {
            const streamUrl = getTrackAudioUrl(targetTrack);
            const checkRes = await fetch(streamUrl, {
              method: 'HEAD',
              signal: AbortSignal.timeout(3000),
            }).catch(() => null);
            if (checkRes && !checkRes.ok) {
              const errProbe = await fetch(streamUrl, {
                headers: { Range: 'bytes=0-0' },
                signal: AbortSignal.timeout(3000),
              }).catch(() => null);
              if (errProbe && !errProbe.ok) {
                const errData = await readJsonResponse<{ error?: string }>(errProbe).catch(() => ({
                  error: undefined,
                }));
                setIsPlaying(false);
                setAudioError(
                  errData.error ||
                    `Không thể phát bài hát này (mã HTTP ${errProbe.status}). Hãy kiểm tra Backblaze B2.`
                );
                return;
              }
            }
            if (await playOnPlainFallback(streamUrl)) {
              return;
            }
          } catch {
            // continue to error display
          }
        }

        if (isStaleAttempt()) return;
        setIsPlaying(false);
        const code = failedEl.error?.code;
        setAudioError(
          `Không thể phát bài hát này${code ? ` (code=${code})` : ''}. Hãy kiểm tra lại kết nối Backblaze B2 hoặc tệp âm thanh.`
        );
      };

      const flight = runDiagnosis().finally(() => {
        if (diagnoseInFlightRef.current.get(targetTrack.id) === flight) {
          diagnoseInFlightRef.current.delete(targetTrack.id);
        }
      });
      diagnoseInFlightRef.current.set(targetTrack.id, flight);
      return flight;
    },
    [cacheDirectAudioBlobUrl, currentTrack, getTrackAudioUrl, muted, p2p, registerRehydratedAudioUrl, releaseAudioElement, volume]
  );

  const diagnoseFailureRef = useRef(diagnoseAndHandleAudioFailure);
  diagnoseFailureRef.current = diagnoseAndHandleAudioFailure;

  const playTrack = useCallback(
    async (track: Track) => {
      const attemptId = ++playAttemptIdRef.current;
      let countedPlay = false;
      const markPlayed = () => {
        if (!countedPlay) {
          countedPlay = true;
          recordTrackPlay(track.id);
        }
      };

      setAudioError('');
      setTrackEnded(false);
      pausedResumeSeekRef.current = null;
      setCurrentTrackId(track.id);
      pushCurrentTime(0, true);
      setDuration(track.duration || 0);

      if (chromecast.activeDevice) {
        releaseAudioElement(audioRef.current);
        releaseAudioElement(plainAudioRef.current);
        await chromecast.castTrack(chromecast.activeDevice, track, 0);
        if (playAttemptIdRef.current !== attemptId) return;
        markPlayed();
        setIsPlaying(true);
        if (sync.connected && !suppressingSyncBroadcastRef.current) {
          sync.broadcastCommand('play', {
            track,
            currentTime: 0,
            isPlaying: true,
          });
        }
        return;
      }

      let streamUrl = getTrackAudioUrl(track);
      if (!streamUrl && preResolvedNextRef.current?.trackId === track.id) {
        streamUrl = preResolvedNextRef.current.url;
        preResolvedNextRef.current = null;
        if (streamUrl.startsWith('blob:')) {
          registerRehydratedAudioUrl(track.id, streamUrl);
        }
      }
      if (!streamUrl) {
        streamUrl = await resolvePlayableStreamUrl(track);
      }
      if (playAttemptIdRef.current !== attemptId) return;
      if (!streamUrl) {
        setIsPlaying(false);
        return;
      }

      const isHidden = typeof document !== 'undefined' && document.hidden;
      const playDirectlyOnPlain = async (reason: 'background' | 'cors' = 'background') => {
        const plainEl = plainAudioRef.current;
        if (!plainEl) return;
        const prevPrimaryEl =
          audioRef.current && audioRef.current !== plainEl ? audioRef.current : null;
        plainFallbackReasonRef.current = reason;
        setUseCorsFallback(true);
        useCorsFallbackRef.current = true;
        plainEl.preload = 'auto';
        plainEl.volume = isCapacitorNative() ? 1 : volume;
        plainEl.muted = muted;
        plainEl.dataset.trackId = track.id;
        if (plainEl.src !== streamUrl && !plainEl.src.endsWith(streamUrl)) {
          plainEl.src = streamUrl;
        } else {
          plainEl.currentTime = 0;
        }
        const tryPlayPlain = async (allowRetry: boolean): Promise<void> => {
          try {
            await plainEl.play();
          } catch (err) {
            if (playAttemptIdRef.current !== attemptId) return;
            if (err instanceof DOMException && err.name === 'AbortError') return;
            if (allowRetry) {
              await new Promise<void>((r) => window.setTimeout(r, 140));
              if (playAttemptIdRef.current !== attemptId) return;
              plainEl.load();
              return tryPlayPlain(false);
            }
            throw err;
          }
        };
        try {
          await tryPlayPlain(true);
          if (prevPrimaryEl) {
            releaseAudioElement(prevPrimaryEl);
          }
          if (playAttemptIdRef.current !== attemptId) return;
          markPlayed();
          setIsPlaying(true);
          if (sync.connected && !suppressingSyncBroadcastRef.current) {
            sync.broadcastCommand('play', {
              track,
              currentTime: 0,
              isPlaying: true,
            });
          }
        } catch (err) {
          if (prevPrimaryEl) {
            releaseAudioElement(prevPrimaryEl);
          }
          if (playAttemptIdRef.current !== attemptId) return;
          if (err instanceof DOMException && err.name === 'AbortError') return;
          diagnoseFailureRef.current(plainEl, true, track);
        }
      };

      // If screen is off on Android or already using native plain <audio> while hidden, route cleanly via plain <audio>
      // to avoid WebAudio AudioContext underrun pops ("bụp") or background suspension during next-track transitions
      if (isHidden && (useCorsFallbackRef.current || isCapacitorNative()) && plainAudioRef.current) {
        await playDirectlyOnPlain(
          plainFallbackReasonRef.current === 'cors' ? 'cors' : 'background'
        );
        return;
      }

      plainFallbackReasonRef.current = 'none';
      setUseCorsFallback(false);
      useCorsFallbackRef.current = false;
      releaseAudioElement(plainAudioRef.current);

      const audioEl = audioRef.current;
      if (!audioEl) return;

      if (needsAudioGraph() || audioCtxRef.current) {
        ensureAudioGraph();
      }
      if (audioCtxRef.current && audioCtxRef.current.state === 'suspended') {
        await Promise.race([
          audioCtxRef.current.resume().catch(() => {}),
          new Promise<void>((r) => window.setTimeout(r, 140)),
        ]);
        if (playAttemptIdRef.current !== attemptId) return;
        const postResumeState = audioCtxRef.current?.state as AudioContextState | undefined;
        // If Android WebView refuses to resume AudioContext while screen is off, route through plain <audio>
        if (
          typeof document !== 'undefined' &&
          document.hidden &&
          postResumeState &&
          postResumeState !== 'running' &&
          plainAudioRef.current
        ) {
          await playDirectlyOnPlain();
          return;
        }
      }

      audioEl.preload = 'auto';
      audioEl.dataset.trackId = track.id;
      if (audioEl.src !== streamUrl && !audioEl.src.endsWith(streamUrl)) {
        audioEl.src = streamUrl;
      } else {
        audioEl.currentTime = 0;
      }

      try {
        await audioEl.play();
        if (playAttemptIdRef.current !== attemptId) return;
        if (
          typeof document !== 'undefined' &&
          document.hidden &&
          audioCtxRef.current &&
          audioCtxRef.current.state === 'suspended' &&
          plainAudioRef.current
        ) {
          await playDirectlyOnPlain();
          return;
        }
        markPlayed();
        setIsPlaying(true);
        if (sync.connected && !suppressingSyncBroadcastRef.current) {
          sync.broadcastCommand('play', {
            track,
            currentTime: 0,
            isPlaying: true,
          });
        }
      } catch (err) {
        if (playAttemptIdRef.current !== attemptId) return;
        if (err instanceof DOMException && err.name === 'AbortError') return;
        if (typeof document !== 'undefined' && document.hidden && plainAudioRef.current) {
          await playDirectlyOnPlain('background');
          return;
        }
        diagnoseFailureRef.current(audioEl, false, track);
      }
    },
    [
      chromecast,
      ensureAudioGraph,
      getTrackAudioUrl,
      muted,
      needsAudioGraph,
      recordTrackPlay,
      registerRehydratedAudioUrl,
      releaseAudioElement,
      resolvePlayableStreamUrl,
      sync,
      volume,
    ]
  );

  useEffect(() => {
    const activeEl = getActiveAudioEl();
    if (!activeEl || !currentTrack) return;
    if (isPlayingRef.current) return;
    if (activeEl.dataset.trackId === currentTrack.id && activeEl.src) return;
    const streamUrl = getTrackAudioUrl(currentTrack);
    if (streamUrl) {
      activeEl.preload = 'metadata';
      activeEl.dataset.trackId = currentTrack.id;
      if (activeEl.src !== streamUrl && !activeEl.src.endsWith(streamUrl)) {
        activeEl.src = streamUrl;
      }
      pushCurrentTime(0, true);
      setDuration(currentTrack.duration || 0);
    }
  }, [currentTrack, getActiveAudioEl, getTrackAudioUrl, pushCurrentTime]);

  const togglePlayPause = useCallback(async () => {
    const targetTrack = currentTrack || allTracks[0] || null;
    if (!targetTrack) return;

    if (chromecast.activeDevice) {
      releaseAudioElement(audioRef.current);
      releaseAudioElement(plainAudioRef.current);
      if (chromecast.castStatus.state === 'playing' || (chromecast.castStatus.state !== 'paused' && isPlaying)) {
        await chromecast.controlPlayback('pause');
        setIsPlaying(false);
      } else if (chromecast.castStatus.state === 'paused') {
        await chromecast.controlPlayback('resume');
        setIsPlaying(true);
      } else {
        await chromecast.castTrack(chromecast.activeDevice, targetTrack, currentTimeRef.current);
        setIsPlaying(true);
      }
      return;
    }

    if (!currentTrack) {
      await playTrack(targetTrack);
      return;
    }

    const audioEl = getActiveAudioEl();
    if (!audioEl) return;
    setAudioError('');

    if (audioEl.paused) {
      playAttemptIdRef.current += 1;
      setTrackEnded(false);
      const savedPaused =
        pausedResumeSeekRef.current?.trackId === targetTrack.id
          ? pausedResumeSeekRef.current.timeSec
          : 0;
      const resumeTime =
        Number.isFinite(audioEl.currentTime) && audioEl.currentTime > 0
          ? audioEl.currentTime
          : savedPaused;
      pausedResumeSeekRef.current = null;
      const streamUrl = await resolvePlayableStreamUrl(targetTrack);

      const isBgNative =
        typeof document !== 'undefined' && document.hidden && isCapacitorNative();

      if (!useCorsFallbackRef.current && isBgNative && plainAudioRef.current && streamUrl) {
        releaseAudioElement(audioRef.current);
        plainFallbackReasonRef.current = 'background';
        setUseCorsFallback(true);
        useCorsFallbackRef.current = true;
        const plainEl = plainAudioRef.current;
        plainEl.preload = 'auto';
        plainEl.volume = 1;
        plainEl.muted = muted;
        plainEl.dataset.trackId = targetTrack.id;
        if (plainEl.src !== streamUrl && !plainEl.src.endsWith(streamUrl)) {
          plainEl.src = streamUrl;
        }
        if (resumeTime > 0) {
          seekElementSafely(plainEl, resumeTime);
        }
        plainEl
          .play()
          .then(() => {
            setIsPlaying(true);
            if (sync.connected && !suppressingSyncBroadcastRef.current) {
              sync.broadcastCommand('play', {
                track: targetTrack,
                currentTime: plainEl.currentTime,
                isPlaying: true,
              });
            }
          })
          .catch((err) => {
            if (err instanceof DOMException && err.name === 'AbortError') return;
            diagnoseFailureRef.current(plainEl, true, targetTrack);
          });
        return;
      }

      // If screen is back ON and playback had switched to plainAudio only for background stability,
      // switch back to primary <audio> so WebAudio AnalyserNode & EQ work again.
      let targetAudioEl = audioEl;
      if (
        !(typeof document !== 'undefined' && document.hidden) &&
        useCorsFallbackRef.current &&
        plainFallbackReasonRef.current === 'background' &&
        audioRef.current
      ) {
        releaseAudioElement(plainAudioRef.current);
        plainFallbackReasonRef.current = 'none';
        useCorsFallbackRef.current = false;
        setUseCorsFallback(false);
        targetAudioEl = audioRef.current;
      }

      if (!useCorsFallbackRef.current) {
        if (needsAudioGraph() || audioCtxRef.current) {
          ensureAudioGraph();
        }
        if (audioCtxRef.current && audioCtxRef.current.state !== 'running') {
          await Promise.race([
            audioCtxRef.current.resume().catch(() => {}),
            new Promise<void>((r) => window.setTimeout(r, 140)),
          ]);
          const postResume = audioCtxRef.current?.state as AudioContextState | undefined;
          if (
            typeof document !== 'undefined' &&
            document.hidden &&
            postResume &&
            postResume !== 'running' &&
            plainAudioRef.current &&
            streamUrl
          ) {
            releaseAudioElement(audioRef.current);
            plainFallbackReasonRef.current = 'background';
            setUseCorsFallback(true);
            useCorsFallbackRef.current = true;
            const plainEl = plainAudioRef.current;
            plainEl.preload = 'auto';
            plainEl.volume = isCapacitorNative() ? 1 : volume;
            plainEl.muted = muted;
            plainEl.dataset.trackId = targetTrack.id;
            if (plainEl.src !== streamUrl && !plainEl.src.endsWith(streamUrl)) {
              plainEl.src = streamUrl;
            }
            if (resumeTime > 0) {
              seekElementSafely(plainEl, resumeTime);
            }
            plainEl
              .play()
              .then(() => {
                setIsPlaying(true);
                if (sync.connected && !suppressingSyncBroadcastRef.current) {
                  sync.broadcastCommand('play', {
                    track: targetTrack,
                    currentTime: plainEl.currentTime,
                    isPlaying: true,
                  });
                }
              })
              .catch((err) => {
                if (err instanceof DOMException && err.name === 'AbortError') return;
                diagnoseFailureRef.current(plainEl, true, targetTrack);
              });
            return;
          }
        }
      }

      targetAudioEl.preload = 'auto';
      targetAudioEl.dataset.trackId = targetTrack.id;
      const srcReloaded = Boolean(
        streamUrl &&
          targetAudioEl.src !== streamUrl &&
          !targetAudioEl.src.endsWith(streamUrl)
      );
      if (streamUrl && srcReloaded) {
        targetAudioEl.src = streamUrl;
      }
      if (resumeTime > 0 && (srcReloaded || targetAudioEl.currentTime < 0.25)) {
        seekElementSafely(targetAudioEl, resumeTime);
      }
      targetAudioEl
        .play()
        .then(() => {
          setIsPlaying(true);
          if (sync.connected && !suppressingSyncBroadcastRef.current) {
            sync.broadcastCommand('play', {
              track: targetTrack,
              currentTime: targetAudioEl.currentTime,
              isPlaying: true,
            });
          }
        })
        .catch((err) => {
          if (err instanceof DOMException && err.name === 'AbortError') return;
          diagnoseFailureRef.current(targetAudioEl, useCorsFallbackRef.current, targetTrack);
        });
    } else {
      const pauseAt = Number.isFinite(audioEl.currentTime) ? audioEl.currentTime : currentTimeRef.current;
      pausedResumeSeekRef.current = { trackId: targetTrack.id, timeSec: pauseAt };
      audioEl.pause();
      audioEl.preload = 'metadata';
      setIsPlaying(false);
      if (sync.connected && !suppressingSyncBroadcastRef.current) {
        sync.broadcastCommand('pause', {
          track: targetTrack,
          currentTime: pauseAt,
          isPlaying: false,
        });
      }
    }
  }, [
    allTracks,
    chromecast,
    currentTrack,
    ensureAudioGraph,
    getActiveAudioEl,
    isPlaying,
    muted,
    needsAudioGraph,
    playTrack,
    releaseAudioElement,
    resolvePlayableStreamUrl,
    seekElementSafely,
    sync,
    volume,
  ]);

  const handleNext = useCallback(() => {
    if (playbackQueue.length === 0) return;
    setTrackEnded(false);
    if (shuffle && playbackQueue.length > 1) {
      const candidates = playbackQueue.filter((t) => t.id !== currentTrack?.id);
      const randomTrack = candidates[Math.floor(Math.random() * candidates.length)];
      if (randomTrack) playTrack(randomTrack);
      return;
    }
    const idx = playbackQueue.findIndex((t) => t.id === currentTrack?.id);
    const nextIdx = idx === -1 ? 0 : (idx + 1) % playbackQueue.length;
    playTrack(playbackQueue[nextIdx]);
  }, [playbackQueue, currentTrack, shuffle, playTrack]);

  const triggerDiceVisualShake = useCallback(() => {
    setDiceShaking(false);
    if (diceShakeTimerRef.current !== null) {
      window.clearTimeout(diceShakeTimerRef.current);
      diceShakeTimerRef.current = null;
    }
    window.requestAnimationFrame(() => {
      setDiceShaking(true);
      diceShakeTimerRef.current = window.setTimeout(() => {
        diceShakeTimerRef.current = null;
        setDiceShaking(false);
      }, 600);
    });
  }, []);

  const handleShakeRandomNext = useCallback(() => {
    if (playbackQueue.length === 0) return;
    triggerDiceVisualShake();
    playUiSound('dice');
    handleNext();
  }, [playbackQueue.length, triggerDiceVisualShake, handleNext]);

  const handleShakeRandomNextRef = useRef(handleShakeRandomNext);
  handleShakeRandomNextRef.current = handleShakeRandomNext;

  const handleSeek = useCallback(
    (timeSec: number) => {
      if (chromecast.activeDevice) {
        if (duration > 0 && timeSec < duration - 0.35) {
          setTrackEnded(false);
        }
        pushCurrentTime(timeSec, true);
        void chromecast.controlPlayback('seek', { seekSec: timeSec });
        return;
      }
      const audioEl = getActiveAudioEl();
      if (!audioEl) return;
      if (duration > 0 && timeSec < duration - 0.35) {
        setTrackEnded(false);
      }
      audioEl.currentTime = timeSec;
      pushCurrentTime(timeSec, true);
      setNativeMediaSyncSeq((s) => s + 1);
      if (
        typeof navigator !== 'undefined' &&
        'mediaSession' in navigator &&
        navigator.mediaSession.setPositionState
      ) {
        const dur = Number.isFinite(audioEl.duration) && audioEl.duration > 0 ? audioEl.duration : duration;
        if (dur > 0) {
          try {
            navigator.mediaSession.setPositionState({
              duration: dur,
              playbackRate: 1,
              position: Math.min(dur, Math.max(0, timeSec)),
            });
          } catch {
            // Ignore position state errors
          }
        }
      }
      if (sync.connected && !suppressingSyncBroadcastRef.current) {
        sync.broadcastCommand('seek', {
          track: currentTrack,
          currentTime: timeSec,
          isPlaying: !audioEl.paused,
        });
      }
    },
    [chromecast, currentTrack, duration, getActiveAudioEl, pushCurrentTime, sync]
  );

  const handlePrev = useCallback(() => {
    if (playbackQueue.length === 0) return;
    setTrackEnded(false);
    if (chromecast.activeDevice) {
      if (currentTimeRef.current > 3) {
        handleSeek(0);
        return;
      }
    } else {
      const audioEl = getActiveAudioEl();
      if (audioEl && audioEl.currentTime > 3) {
        audioEl.currentTime = 0;
        return;
      }
    }
    const idx = playbackQueue.findIndex((t) => t.id === currentTrack?.id);
    const prevIdx = idx <= 0 ? playbackQueue.length - 1 : idx - 1;
    playTrack(playbackQueue[prevIdx]);
  }, [playbackQueue, chromecast.activeDevice, currentTrack, getActiveAudioEl, handleSeek, playTrack]);

  const currentQueueIndex = useMemo(
    () => (currentTrack ? playbackQueue.findIndex((t) => t.id === currentTrack.id) : -1),
    [playbackQueue, currentTrack]
  );
  const prevTrack = useMemo(() => {
    if (playbackQueue.length === 0) return null;
    if (currentQueueIndex < 0) return playbackQueue[playbackQueue.length - 1] || null;
    if (playbackQueue.length <= 1) return null;
    return playbackQueue[(currentQueueIndex - 1 + playbackQueue.length) % playbackQueue.length] || null;
  }, [playbackQueue, currentQueueIndex]);
  const nextTrack = useMemo(() => {
    if (playbackQueue.length === 0) return null;
    if (currentQueueIndex < 0) return playbackQueue[0] || null;
    if (playbackQueue.length <= 1) return null;
    return playbackQueue[(currentQueueIndex + 1) % playbackQueue.length] || null;
  }, [playbackQueue, currentQueueIndex]);

  useEffect(() => {
    if (!nextTrack || !isPlaying) return;
    const direct = getTrackAudioUrl(nextTrack);
    if (direct) {
      const prev = preResolvedNextRef.current;
      if (
        prev &&
        prev.url !== direct &&
        prev.url.startsWith('blob:') &&
        rehydratedAudioUrlRef.current?.url !== prev.url
      ) {
        URL.revokeObjectURL(prev.url);
      }
      preResolvedNextRef.current = { trackId: nextTrack.id, url: direct };
      return;
    }
    if (preResolvedNextRef.current?.trackId === nextTrack.id && preResolvedNextRef.current.url) {
      return;
    }
    if (nextTrack.source !== 'offline') return;
    let cancelled = false;
    void getOfflineTrackBlob(nextTrack)
      .then((blob) => {
        if (cancelled || !blob) return;
        const url = URL.createObjectURL(blob);
        const prev = preResolvedNextRef.current;
        if (
          prev &&
          prev.url !== url &&
          prev.url.startsWith('blob:') &&
          rehydratedAudioUrlRef.current?.url !== prev.url
        ) {
          URL.revokeObjectURL(prev.url);
        }
        preResolvedNextRef.current = { trackId: nextTrack.id, url };
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [getTrackAudioUrl, isPlaying, nextTrack]);

  const handleSwipePrev = useCallback(() => {
    if (playbackQueue.length === 0) return;
    setTrackEnded(false);
    if (prevTrack) {
      void playTrack(prevTrack);
      return;
    }
    const prevIdx = currentQueueIndex <= 0 ? playbackQueue.length - 1 : currentQueueIndex - 1;
    void playTrack(playbackQueue[prevIdx]);
  }, [playbackQueue, currentQueueIndex, playTrack, prevTrack]);

  const stopPlaybackForSleepTimer = useCallback(() => {
    setSleepTimer(null);
    if (chromecast.activeDevice) {
      void chromecast.controlPlayback('pause');
      setIsPlaying(false);
      return;
    }
    const activeEl = getActiveAudioEl();
    if (activeEl) {
      const pauseAt = Number.isFinite(activeEl.currentTime)
        ? activeEl.currentTime
        : currentTimeRef.current;
      if (currentTrack?.id) {
        pausedResumeSeekRef.current = { trackId: currentTrack.id, timeSec: pauseAt };
      }
      activeEl.pause();
      activeEl.preload = 'metadata';
    }
    setIsPlaying(false);
    if (sync.connected && !suppressingSyncBroadcastRef.current) {
      sync.broadcastCommand('pause', {
        track: currentTrack,
        currentTime: currentTimeRef.current,
        isPlaying: false,
      });
    }
  }, [chromecast, currentTrack, getActiveAudioEl, sync]);

  useEffect(() => {
    if (!sleepTimer || sleepTimer.mode !== 'clock') return;
    const checkClockTimer = () => {
      const now = Date.now();
      setSleepClockNow(now);
      if (now >= sleepTimer.targetTimestampMs) {
        stopPlaybackForSleepTimer();
      }
    };
    checkClockTimer();
    const intervalId = window.setInterval(checkClockTimer, 1000);
    const handleVisibility = () => {
      if (!document.hidden) checkClockTimer();
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [sleepTimer, stopPlaybackForSleepTimer]);

  const handleOpenSleepModal = useCallback(() => {
    setOpenToolbarMenu(null);
    if (sleepTimer?.mode === 'tracks') {
      setSleepModalTab('tracks');
      setSleepTrackDraft(Math.max(1, sleepTimer.remainingTracks));
    } else if (sleepTimer?.mode === 'clock') {
      setSleepModalTab('clock');
      setSleepTimeDraft(formatTimeInputFromMs(sleepTimer.targetTimestampMs));
    } else {
      setSleepTimeDraft(formatTimeInputFromMs(Date.now() + 30 * 60 * 1000));
    }
    setSleepClockNow(Date.now());
    setSleepModalOpen(true);
  }, [sleepTimer]);

  const handleStartTrackSleepTimer = useCallback((count: number) => {
    const safeCount = Math.max(1, Math.min(99, Math.round(count)));
    setSleepTrackDraft(safeCount);
    setSleepTimer({ mode: 'tracks', remainingTracks: safeCount });
    setSleepModalOpen(false);
  }, []);

  const handleStartClockSleepTimer = useCallback((timeStr: string) => {
    const now = Date.now();
    const target = computeNextClockTarget(timeStr, now);
    setSleepClockNow(now);
    setSleepTimer({
      mode: 'clock',
      targetTimestampMs: target.targetTimestampMs,
      label: target.label,
      isTomorrow: target.isTomorrow,
    });
    setSleepModalOpen(false);
  }, []);

  const handleStartMinutesSleepTimer = useCallback((minutes: number) => {
    const now = Date.now();
    const targetMs = now + Math.max(1, minutes) * 60 * 1000;
    const label = formatTimeInputFromMs(targetMs);
    const isTomorrow = new Date(targetMs).getDate() !== new Date(now).getDate();
    setSleepTimeDraft(label);
    setSleepClockNow(now);
    setSleepTimer({
      mode: 'clock',
      targetTimestampMs: targetMs,
      label,
      isTomorrow,
    });
    setSleepModalOpen(false);
  }, []);

  const handleCancelSleepTimer = useCallback(() => {
    setSleepTimer(null);
    setSleepModalOpen(false);
  }, []);

  const handleCloseApp = useCallback(async () => {
    setOpenToolbarMenu(null);
    setSleepModalOpen(false);
    setSleepTimer(null);
    setShowVolumePopover(false);
    setSettingsOpen(false);
    setCastModalOpen(false);
    setTrackEditMode(null);
    setIsPlaying(false);

    releaseAudioElement(audioRef.current);
    releaseAudioElement(plainAudioRef.current);

    if (audioCtxRef.current && audioCtxRef.current.state === 'running') {
      audioCtxRef.current.suspend().catch(() => {});
    }
    if (chromecast.activeDevice) {
      chromecast.disconnect().catch(() => {});
    }
    if (sync.connected) {
      sync.leaveRoom();
    }

    if (isCapacitorNative()) {
      const exited = await exitNativeApp();
      if (exited) return;
    }

    try {
      window.close();
    } catch {
      // Ignore browser window.close restrictions
    }
    window.setTimeout(() => {
      setAppExitedBanner(true);
    }, 180);
  }, [chromecast, releaseAudioElement, sync]);

  const handleCastTrackEnded = useCallback(() => {
    if (!chromecast.activeDevice || playbackQueue.length === 0) return;
    const activeSleep = sleepTimerRef.current;
    if (activeSleep?.mode === 'tracks') {
      if (activeSleep.remainingTracks <= 1) {
        setSleepTimer(null);
        setTrackEnded(true);
        setIsPlaying(false);
        return;
      }
      setSleepTimer({
        mode: 'tracks',
        remainingTracks: activeSleep.remainingTracks - 1,
      });
    }
    if (repeatMode === 'one' && currentTrack) {
      void chromecast.castTrack(chromecast.activeDevice, currentTrack, 0);
      return;
    }
    if (repeatMode === 'off') {
      const idx = playbackQueue.findIndex((t) => t.id === currentTrack?.id);
      if (idx === playbackQueue.length - 1 && !shuffle) {
        setTrackEnded(true);
        setIsPlaying(false);
        return;
      }
    }
    setTrackEnded(true);
    handleNext();
  }, [playbackQueue, chromecast, currentTrack, handleNext, repeatMode, shuffle]);
  handleCastTrackEndedRef.current = handleCastTrackEnded;

  // Sync Chromecast playback status into player state & release local decoders while casting
  useEffect(() => {
    if (!chromecast.activeDevice) return;
    releaseAudioElement(audioRef.current);
    releaseAudioElement(plainAudioRef.current);
    if (chromecast.castStatus.state === 'playing' || chromecast.castStatus.state === 'buffering') {
      setIsPlaying(true);
    } else if (chromecast.castStatus.state === 'paused') {
      setIsPlaying(false);
    }
    if (
      typeof chromecast.castStatus.positionSec === 'number' &&
      Number.isFinite(chromecast.castStatus.positionSec)
    ) {
      setCurrentTime(chromecast.castStatus.positionSec);
    }
    if (
      typeof chromecast.castStatus.durationSec === 'number' &&
      Number.isFinite(chromecast.castStatus.durationSec) &&
      chromecast.castStatus.durationSec > 0
    ) {
      setDuration(chromecast.castStatus.durationSec);
    }
  }, [chromecast.activeDevice, chromecast.castStatus, releaseAudioElement]);

  useEffect(() => {
    if (!chromecast.activeDevice || !isPlaying) return;
    const timer = window.setInterval(() => {
      setCurrentTime((prev) => (duration > 0 ? Math.min(duration, prev + 1) : prev + 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [chromecast.activeDevice, duration, isPlaying]);

  const handleTrackEnded = useCallback(() => {
    const attemptKey = playAttemptIdRef.current;
    if (endedHandledAttemptRef.current === attemptKey) return;
    endedHandledAttemptRef.current = attemptKey;

    const activeSleep = sleepTimerRef.current;
    if (activeSleep?.mode === 'tracks') {
      if (activeSleep.remainingTracks <= 1) {
        setSleepTimer(null);
        setTrackEnded(true);
        setIsPlaying(false);
        const activeEl = getActiveAudioEl();
        if (activeEl) {
          activeEl.pause();
          activeEl.preload = 'metadata';
        }
        return;
      }
      setSleepTimer({
        mode: 'tracks',
        remainingTracks: activeSleep.remainingTracks - 1,
      });
    }

    const activeEl = getActiveAudioEl();
    if (repeatMode === 'one' && activeEl) {
      endedHandledAttemptRef.current = -1;
      activeEl.currentTime = 0;
      activeEl
        .play()
        .then(() => {
          setNativeMediaSyncSeq((s) => s + 1);
        })
        .catch(() => {
          if (currentTrack) playTrack(currentTrack);
        });
      return;
    }
    if (repeatMode === 'off') {
      const idx = playbackQueue.findIndex((t) => t.id === currentTrack?.id);
      if (idx === playbackQueue.length - 1 && !shuffle) {
        setTrackEnded(true);
        setIsPlaying(false);
        return;
      }
    }
    setTrackEnded(true);
    handleNext();
  }, [playbackQueue, currentTrack, getActiveAudioEl, handleNext, playTrack, repeatMode, shuffle]);

  const handleTrackEndedRef = useRef(handleTrackEnded);
  handleTrackEndedRef.current = handleTrackEnded;
  const handleNextRef = useRef(handleNext);
  handleNextRef.current = handleNext;
  const handlePrevRef = useRef(handlePrev);
  handlePrevRef.current = handlePrev;
  const handleSeekRef = useRef(handleSeek);
  handleSeekRef.current = handleSeek;
  const togglePlayPauseRef = useRef(togglePlayPause);
  togglePlayPauseRef.current = togglePlayPause;

  const restoreAudioElementFromBackgroundPlain = useCallback(async () => {
    if (!useCorsFallbackRef.current || plainFallbackReasonRef.current !== 'background') return;
    if (typeof document !== 'undefined' && document.hidden) return;
    if (backgroundRestoreInFlightRef.current) return;

    const plainEl = plainAudioRef.current;
    const audioEl = audioRef.current;
    if (!plainEl || !audioEl) return;

    const track = currentTrackRef.current;
    const trackId = plainEl.dataset.trackId || track?.id || '';

    if (!isPlayingRef.current || plainEl.paused) {
      if (trackId && Number.isFinite(plainEl.currentTime) && plainEl.currentTime > 0) {
        pausedResumeSeekRef.current = { trackId, timeSec: plainEl.currentTime };
      }
      plainFallbackReasonRef.current = 'none';
      useCorsFallbackRef.current = false;
      setUseCorsFallback(false);
      releaseAudioElement(plainEl);
      return;
    }

    backgroundRestoreInFlightRef.current = true;
    try {
      const streamUrl =
        plainEl.currentSrc ||
        plainEl.src ||
        (track ? await resolvePlayableStreamUrl(track) : '');

      if (
        !streamUrl ||
        (typeof document !== 'undefined' && document.hidden) ||
        !isPlayingRef.current ||
        !useCorsFallbackRef.current ||
        plainFallbackReasonRef.current !== 'background'
      ) {
        return;
      }

      ensureAudioGraph(true);
      if (audioCtxRef.current && audioCtxRef.current.state !== 'running') {
        await Promise.race([
          audioCtxRef.current.resume().catch(() => {}),
          new Promise<void>((r) => window.setTimeout(r, 180)),
        ]);
      }

      audioEl.preload = 'auto';
      audioEl.volume = isCapacitorNative() ? 1 : volumeRef.current;
      audioEl.muted = mutedRef.current;
      audioEl.dataset.trackId = trackId;
      if (audioEl.src !== streamUrl && !audioEl.src.endsWith(streamUrl)) {
        audioEl.src = streamUrl;
      }
      const initialPos = Number.isFinite(plainEl.currentTime) ? plainEl.currentTime : 0;
      if (initialPos > 0) {
        seekElementSafely(audioEl, initialPos);
      }

      await audioEl.play();

      const activeTrackId = plainEl.dataset.trackId || currentTrackIdRef.current || '';
      if (
        (typeof document !== 'undefined' && document.hidden) ||
        !isPlayingRef.current ||
        !useCorsFallbackRef.current ||
        plainFallbackReasonRef.current !== 'background' ||
        (activeTrackId && audioEl.dataset.trackId !== activeTrackId)
      ) {
        releaseAudioElement(audioEl);
        return;
      }

      const livePos = Number.isFinite(plainEl.currentTime) ? plainEl.currentTime : initialPos;
      if (livePos > 0 && Math.abs(audioEl.currentTime - livePos) > 0.28) {
        seekElementSafely(audioEl, livePos);
      }

      plainFallbackReasonRef.current = 'none';
      useCorsFallbackRef.current = false;
      setUseCorsFallback(false);
      releaseAudioElement(plainEl);

      if (audioCtxRef.current && audioCtxRef.current.state !== 'running') {
        audioCtxRef.current.resume().catch(() => {});
      }
      if (analyserRef.current) {
        setAnalyserState(analyserRef.current);
      }
    } catch {
      releaseAudioElement(audioEl);
      plainFallbackReasonRef.current = 'cors';
    } finally {
      backgroundRestoreInFlightRef.current = false;
    }
  }, [ensureAudioGraph, releaseAudioElement, resolvePlayableStreamUrl, seekElementSafely]);

  const handoffToBackgroundPlain = useCallback(async () => {
    if (useCorsFallbackRef.current) return;
    if (backgroundHandoffInFlightRef.current) return;
    const audioEl = audioRef.current;
    const plainEl = plainAudioRef.current;
    if (!audioEl || !plainEl || !isPlayingRef.current) return;

    const track = currentTrackRef.current;
    const trackId = audioEl.dataset.trackId || track?.id || '';
    const streamUrl =
      audioEl.currentSrc ||
      audioEl.src ||
      (track ? await resolvePlayableStreamUrl(track) : '');
    if (!streamUrl || !isPlayingRef.current || useCorsFallbackRef.current) return;

    backgroundHandoffInFlightRef.current = true;
    try {
      const pos = Number.isFinite(audioEl.currentTime) ? audioEl.currentTime : 0;
      plainFallbackReasonRef.current = 'background';
      useCorsFallbackRef.current = true;
      setUseCorsFallback(true);
      plainEl.preload = 'auto';
      plainEl.volume = isCapacitorNative() ? 1 : volumeRef.current;
      plainEl.muted = mutedRef.current;
      plainEl.dataset.trackId = trackId;
      if (plainEl.src !== streamUrl && !plainEl.src.endsWith(streamUrl)) {
        plainEl.src = streamUrl;
      }
      if (pos > 0) {
        seekElementSafely(plainEl, pos);
      }
      await plainEl.play();
      releaseAudioElement(audioEl);
    } catch {
      plainFallbackReasonRef.current = 'none';
      useCorsFallbackRef.current = false;
      setUseCorsFallback(false);
    } finally {
      backgroundHandoffInFlightRef.current = false;
    }
  }, [releaseAudioElement, resolvePlayableStreamUrl, seekElementSafely]);
  const handoffToBackgroundPlainRef = useRef(handoffToBackgroundPlain);
  handoffToBackgroundPlainRef.current = handoffToBackgroundPlain;

  // Watchdog to ensure ended tracks advance & suspended AudioContext hands off cleanly in background
  useEffect(() => {
    if (!isPlaying || chromecast.activeDevice) return;
    const timer = window.setInterval(() => {
      if (!isPlayingRef.current) return;
      const activeEl = getActiveAudioEl();
      if (!activeEl) return;
      const dur = Number.isFinite(activeEl.duration) ? activeEl.duration : 0;
      const cur = Number.isFinite(activeEl.currentTime) ? activeEl.currentTime : 0;
      if (
        activeEl.ended ||
        (dur > 1 && cur >= dur - 0.22 && (activeEl.paused || (typeof document !== 'undefined' && document.hidden)))
      ) {
        handleTrackEndedRef.current();
        return;
      }
      if (
        typeof document !== 'undefined' &&
        document.hidden &&
        isCapacitorNative() &&
        !useCorsFallbackRef.current &&
        audioCtxRef.current &&
        audioCtxRef.current.state === 'suspended'
      ) {
        void handoffToBackgroundPlainRef.current();
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [chromecast.activeDevice, getActiveAudioEl, isPlaying]);

  // Trim image caches, release idle decoders & suspend WebAudio on background; recover when visible
  useEffect(() => {
    let resumeRetryTimers: number[] = [];
    const clearResumeRetryTimers = () => {
      resumeRetryTimers.forEach((id) => window.clearTimeout(id));
      resumeRetryTimers = [];
    };

    const trimCachesNow = () => {
      const keepTrackId = currentTrackIdRef.current || '';
      const keepPrefix = keepTrackId ? `${keepTrackId}|` : '';
      widgetCoverDataCacheRef.current.forEach((_, key) => {
        if (!keepPrefix || !key.startsWith(keepPrefix)) {
          widgetCoverDataCacheRef.current.delete(key);
        }
      });
      directBlobCacheRef.current.forEach((url, key) => {
        if (key !== keepTrackId) {
          directBlobCacheRef.current.delete(key);
          if (url.startsWith('blob:')) URL.revokeObjectURL(url);
        }
      });
    };

    const wakeAudioGraphAndVisualizer = () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      if (!isPlayingRef.current) return;

      if (useCorsFallbackRef.current && plainFallbackReasonRef.current === 'background') {
        void restoreAudioElementFromBackgroundPlain();
        return;
      }

      if (!useCorsFallbackRef.current) {
        if (!audioCtxRef.current && needsAudioGraph()) {
          ensureAudioGraph();
        }
        const ctx = audioCtxRef.current;
        if (ctx && ctx.state !== 'running') {
          ctx.resume().catch(() => {});
          clearResumeRetryTimers();
          [160, 520].forEach((delay) => {
            const id = window.setTimeout(() => {
              if (!document.hidden && isPlayingRef.current && ctx.state !== 'running') {
                ctx.resume().catch(() => {});
              }
            }, delay);
            resumeRetryTimers.push(id);
          });
        }
        if (analyserRef.current) {
          setAnalyserState((prev) => prev || analyserRef.current);
        }
      }
    };

    const handleVisibility = () => {
      const hidden = document.hidden;
      setIsAppHidden(hidden);

      if (backgroundTrimTimerRef.current !== null) {
        window.clearTimeout(backgroundTrimTimerRef.current);
        backgroundTrimTimerRef.current = null;
      }

      if (hidden) {
        clearResumeRetryTimers();
        const keepTrackId = currentTrackIdRef.current || '';
        if (!isPlayingRef.current) {
          trimCachesNow();
          const activeEl = getActiveAudioEl();
          if (keepTrackId && activeEl && Number.isFinite(activeEl.currentTime) && activeEl.currentTime > 0) {
            pausedResumeSeekRef.current = { trackId: keepTrackId, timeSec: activeEl.currentTime };
          }
          releaseAudioElement(audioRef.current);
          releaseAudioElement(plainAudioRef.current);
          if (audioCtxRef.current?.state === 'running') {
            audioCtxRef.current.suspend().catch(() => {});
          }
        } else {
          // Defer cache/decoder trimming slightly so background screen-off transition doesn't trigger audio pops
          backgroundTrimTimerRef.current = window.setTimeout(() => {
            backgroundTrimTimerRef.current = null;
            if (!document.hidden) return;
            trimCachesNow();
            releaseAudioElement(useCorsFallbackRef.current ? audioRef.current : plainAudioRef.current);
          }, 280);
        }
        return;
      }

      wakeAudioGraphAndVisualizer();
      const activeEl = getActiveAudioEl();
      if (activeEl && isPlayingRef.current && activeEl.ended) {
        handleTrackEndedRef.current();
      }
    };

    const handleForegroundWake = () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      setIsAppHidden(false);
      wakeAudioGraphAndVisualizer();
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pageshow', handleForegroundWake);
    window.addEventListener('focus', handleForegroundWake);
    window.addEventListener('pointerdown', handleForegroundWake, { passive: true });
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pageshow', handleForegroundWake);
      window.removeEventListener('focus', handleForegroundWake);
      window.removeEventListener('pointerdown', handleForegroundWake);
      clearResumeRetryTimers();
      if (backgroundTrimTimerRef.current !== null) {
        window.clearTimeout(backgroundTrimTimerRef.current);
        backgroundTrimTimerRef.current = null;
      }
    };
  }, [
    ensureAudioGraph,
    getActiveAudioEl,
    needsAudioGraph,
    releaseAudioElement,
    restoreAudioElementFromBackgroundPlain,
  ]);

  const [widgetCoverSeq, setWidgetCoverSeq] = useState(0);
  const lastSentLyricsKeyRef = useRef<string>('');

  // Convert local blob: cover URLs into compact JPEG data URLs once per track for native Android widget
  useEffect(() => {
    const rawCover = currentTrack?.coverUrl?.trim() || '';
    if (!isCapacitorNative() || !currentTrack || !rawCover.startsWith('blob:')) return;
    const cacheKey = `${currentTrack.id}|${rawCover}`;
    if (widgetCoverDataCacheRef.current.has(cacheKey)) return;

    let cancelled = false;
    (async () => {
      try {
        const img = new window.Image();
        await new Promise<void>((resolve, reject) => {
          img.onload = () => resolve();
          img.onerror = () => reject(new Error('cover load failed'));
          img.src = rawCover;
        });
        if (cancelled) return;
        const size = 160;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        const sw = img.naturalWidth || img.width || size;
        const sh = img.naturalHeight || img.height || size;
        const crop = Math.min(sw, sh);
        const sx = Math.max(0, (sw - crop) / 2);
        const sy = Math.max(0, (sh - crop) / 2);
        ctx.drawImage(img, sx, sy, crop, crop, 0, 0, size, size);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
        canvas.width = 0;
        canvas.height = 0;
        widgetCoverDataCacheRef.current.set(cacheKey, dataUrl);
        while (widgetCoverDataCacheRef.current.size > 6) {
          const oldestKey = widgetCoverDataCacheRef.current.keys().next().value;
          if (!oldestKey) break;
          widgetCoverDataCacheRef.current.delete(oldestKey);
        }
        setWidgetCoverSeq((s) => s + 1);
      } catch {
        // Ignore non-image or revoked blob URLs
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [currentTrack?.id, currentTrack?.coverUrl]);

  // Web MediaSession + Native Android ForegroundService/WakeLock/MediaSession sync
  useEffect(() => {
    const keepServerAlive = Boolean(chromecast.activeDevice || (sync.connected && sync.role === 'host'));
    const isCasting = Boolean(chromecast.activeDevice);

    if (!currentTrack) {
      setNativeBackgroundPlaybackState({
        playing: false,
        title: 'TNhac',
        artist: 'Chưa chọn bài hát',
        coverUrl: '',
        keepServerAlive,
        casting: isCasting,
      });
      return;
    }

    const activeEl = getActiveAudioEl();
    const pos = isCasting
      ? currentTimeRef.current
      : activeEl && Number.isFinite(activeEl.currentTime)
        ? activeEl.currentTime
        : 0;
    const dur =
      !isCasting && activeEl && Number.isFinite(activeEl.duration) && activeEl.duration > 0
        ? activeEl.duration
        : currentTrack.duration || 0;

    let nativeCoverUrl = '';
    if (currentTrack.lanCoverUrl && currentTrack.hostClientId) {
      nativeCoverUrl = currentTrack.lanCoverUrl;
    } else if (currentTrack.coverUrl) {
      const trimmedCover = currentTrack.coverUrl.trim();
      if (trimmedCover.startsWith('blob:')) {
        nativeCoverUrl =
          widgetCoverDataCacheRef.current.get(`${currentTrack.id}|${trimmedCover}`) || '';
      } else if (/^(https?:|data:image\/)/i.test(trimmedCover) || trimmedCover.startsWith('/')) {
        nativeCoverUrl = resolveApiUrl(trimmedCover);
      }
    } else if (currentTrack.source !== 'offline') {
      nativeCoverUrl = resolveApiUrl(`/api/tracks/${encodeURIComponent(currentTrack.id)}/cover`);
    }

    setNativeBackgroundPlaybackState({
      playing: isPlaying,
      title: currentTrack.title || 'TNhac',
      artist: isCasting
        ? `${currentTrack.artist || 'Nghệ sĩ'} · ${chromecast.activeDevice?.name || 'Chromecast'}`
        : currentTrack.artist || 'Nghệ sĩ',
      album: currentTrack.album || 'TNhac',
      coverUrl: nativeCoverUrl,
      durationSec: dur,
      positionSec: pos,
      keepServerAlive,
      casting: isCasting,
    });

    if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
      try {
        const coverSrc =
          currentTrack.coverUrl &&
          (/^(https?:|data:)/i.test(currentTrack.coverUrl) || currentTrack.coverUrl.startsWith('/'))
            ? resolveApiUrl(currentTrack.coverUrl)
            : undefined;
        navigator.mediaSession.metadata = new MediaMetadata({
          title: currentTrack.title || 'TNhac',
          artist: currentTrack.artist || 'Nghệ sĩ',
          album: currentTrack.album || 'TNhac',
          artwork: coverSrc ? [{ src: coverSrc, sizes: '512x512' }] : [],
        });
        navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';
        if (dur > 0 && navigator.mediaSession.setPositionState) {
          navigator.mediaSession.setPositionState({
            duration: dur,
            playbackRate: 1,
            position: Math.min(dur, Math.max(0, pos)),
          });
        }
      } catch {
        // Ignore MediaMetadata errors on older WebViews
      }
    }
  }, [
    chromecast.activeDevice,
    currentTrack,
    getActiveAudioEl,
    isPlaying,
    nativeMediaSyncSeq,
    sync.connected,
    sync.role,
    widgetCoverSeq,
  ]);

  const parsedWidgetLyrics = useMemo(
    () => (isCapacitorNative() ? parseLyrics(currentTrack?.lyrics) : []),
    [currentTrack?.lyrics]
  );

  const widgetKaraokeTokensByLine = useMemo(
    () =>
      isCapacitorNative()
        ? parsedWidgetLyrics.map((line, idx) =>
            buildLineKaraokeTokens(line, idx, parsedWidgetLyrics, duration)
          )
        : [],
    [parsedWidgetLyrics, duration]
  );

  const syncWidgetLyricsAtTime = useCallback(
    (timeSec: number) => {
      if (!isCapacitorNative()) return;
      const title = currentTrack?.title || 'Trình Phát TNhạc';
      const artist = currentTrack?.artist || 'Đan len cute';
      const playingFlag = isPlaying || Boolean(chromecast.activeDevice);

      let prev = '';
      let current = '';
      let next = '';
      let next2 = '';
      let activeIdx = -1;
      let activeStart = 0;
      let activeEnd = 0;

      if (parsedWidgetLyrics.length === 0) {
        current = currentTrack
          ? 'Chưa có lời bài hát'
          : 'Mở TNhạc để nghe nhạc và xem lời';
      } else {
        const hasTimed = parsedWidgetLyrics.some((line) => line.time !== null);
        if (hasTimed) {
          for (let i = 0; i < parsedWidgetLyrics.length; i += 1) {
            const t = parsedWidgetLyrics[i].time;
            if (t !== null && t <= timeSec + 0.12) {
              activeIdx = i;
            }
          }
          if (activeIdx < 0) {
            current = parsedWidgetLyrics[0]?.text || '';
            next = parsedWidgetLyrics[1]?.text || '';
            next2 = parsedWidgetLyrics[2]?.text || '';
          } else {
            prev = activeIdx > 0 ? parsedWidgetLyrics[activeIdx - 1].text : '';
            current = parsedWidgetLyrics[activeIdx]?.text || '';
            next = parsedWidgetLyrics[activeIdx + 1]?.text || '';
            next2 = parsedWidgetLyrics[activeIdx + 2]?.text || '';

            const tokens = widgetKaraokeTokensByLine[activeIdx] || [];
            if (playingFlag && tokens.length > 0 && current) {
              let cursor = 0;
              const spans = tokens.map((tok) => {
                const found = current.indexOf(tok.word, cursor);
                const start = found >= 0 ? found : cursor;
                const end = found >= 0 ? found + tok.word.length : cursor;
                cursor = Math.max(cursor, end);
                return { start, end, tok };
              });

              let curWordIdx = -1;
              for (let w = 0; w < spans.length; w += 1) {
                if (timeSec >= spans[w].tok.startTime) {
                  curWordIdx = w;
                }
              }

              if (curWordIdx >= 0) {
                activeStart = spans[curWordIdx].start;
                activeEnd = spans[curWordIdx].end;
              }
            }
          }
        } else {
          current = parsedWidgetLyrics[0]?.text || '';
          next = parsedWidgetLyrics[1]?.text || '';
          next2 = parsedWidgetLyrics[2]?.text || '';
        }
      }

      const key = `${currentTrack?.id || ''}|${playingFlag ? 1 : 0}|${activeIdx}|${activeStart}|${activeEnd}|${prev}|${current}|${next}|${next2}`;
      if (key === lastSentLyricsKeyRef.current) return;
      lastSentLyricsKeyRef.current = key;
      void updateNativeWidgetLyrics({
        title,
        artist,
        playing: playingFlag,
        prev,
        current,
        next,
        next2,
        activeStart,
        activeEnd,
      });
    },
    [
      chromecast.activeDevice,
      currentTrack,
      isPlaying,
      parsedWidgetLyrics,
      widgetKaraokeTokensByLine,
    ]
  );

  // Sync live lyrics to Android Home-Screen Lyrics Widget when paused, seeking while paused, or track has no timed lyrics
  useEffect(() => {
    if ((!isPlaying && !chromecast.activeDevice) || parsedWidgetLyrics.length === 0) {
      syncWidgetLyricsAtTime(currentTime);
    }
  }, [chromecast.activeDevice, currentTime, isPlaying, parsedWidgetLyrics.length, syncWidgetLyricsAtTime]);

  // Fast 100ms timer for fluid word-by-word karaoke progression on the Android home-screen widget
  useEffect(() => {
    if (!isCapacitorNative() || (!isPlaying && !chromecast.activeDevice) || parsedWidgetLyrics.length === 0) {
      return;
    }
    const pushLive = () => {
      const liveSec = chromecast.activeDevice
        ? currentTimeRef.current
        : getActiveAudioEl()?.currentTime ?? currentTimeRef.current;
      syncWidgetLyricsAtTime(liveSec);
    };
    pushLive();
    const timerId = window.setInterval(pushLive, 100);
    return () => window.clearInterval(timerId);
  }, [
    chromecast.activeDevice,
    getActiveAudioEl,
    isPlaying,
    parsedWidgetLyrics.length,
    syncWidgetLyricsAtTime,
  ]);

  useEffect(() => {
    if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
      const ms = navigator.mediaSession;
      const safeSet = (action: MediaSessionAction, handler: MediaSessionActionHandler | null) => {
        try {
          ms.setActionHandler(action, handler);
        } catch {
          // Ignore unsupported action
        }
      };
      safeSet('play', () => {
        if (!isPlayingRef.current) togglePlayPauseRef.current();
      });
      safeSet('pause', () => {
        if (isPlayingRef.current) togglePlayPauseRef.current();
      });
      safeSet('previoustrack', () => handlePrevRef.current());
      safeSet('nexttrack', () => handleNextRef.current());
      safeSet('seekto', (details) => {
        if (typeof details.seekTime === 'number') {
          handleSeekRef.current(details.seekTime);
        }
      });
      safeSet('seekbackward', (details) => {
        const el = getActiveAudioEl();
        if (el) handleSeekRef.current(Math.max(0, el.currentTime - (details.seekOffset || 10)));
      });
      safeSet('seekforward', (details) => {
        const el = getActiveAudioEl();
        if (el) handleSeekRef.current(el.currentTime + (details.seekOffset || 10));
      });
    }

    const runWidgetActionNowOrQueue = (act: 'play' | 'next' | 'prev') => {
      if (allTracksRef.current.length === 0) {
        pendingWidgetActionRef.current = act;
        return;
      }
      if (act === 'play') {
        if (!isPlayingRef.current) {
          void togglePlayPauseRef.current();
        }
      } else if (act === 'next') {
        handleNextRef.current();
      } else if (act === 'prev') {
        handlePrevRef.current();
      }
    };

    let cleanupNative = () => {};
    addNativeMediaControlListener((action, seekSec) => {
      if (action === 'play') {
        runWidgetActionNowOrQueue('play');
      } else if (action === 'pause') {
        if (isPlayingRef.current) void togglePlayPauseRef.current();
      } else if (action === 'next') {
        runWidgetActionNowOrQueue('next');
      } else if (action === 'prev') {
        runWidgetActionNowOrQueue('prev');
      } else if (action === 'seek' && typeof seekSec === 'number') {
        handleSeekRef.current(seekSec);
      } else if (action === 'trackEndWatchdog') {
        if (!chromecast.activeDevice && isPlayingRef.current) {
          const activeEl = getActiveAudioEl();
          if (activeEl) {
            const dur = Number.isFinite(activeEl.duration) ? activeEl.duration : 0;
            const cur = Number.isFinite(activeEl.currentTime) ? activeEl.currentTime : 0;
            if (activeEl.ended || (dur > 1 && cur >= dur - 0.5)) {
              handleTrackEndedRef.current();
            } else if (
              typeof document !== 'undefined' &&
              document.hidden &&
              isCapacitorNative() &&
              !useCorsFallbackRef.current &&
              audioCtxRef.current?.state === 'suspended'
            ) {
              void handoffToBackgroundPlainRef.current();
            } else if (activeEl.paused) {
              activeEl.play().catch(() => {
                if (typeof document !== 'undefined' && document.hidden && isCapacitorNative()) {
                  void handoffToBackgroundPlainRef.current();
                }
              });
            }
          }
        }
      } else if (action === 'exit') {
        releaseAudioElement(audioRef.current);
        releaseAudioElement(plainAudioRef.current);
        setIsPlaying(false);
      }
    }).then((fn) => {
      cleanupNative = fn;
    });

    const checkPendingWidgetAction = () => {
      if (!isCapacitorNative()) return;
      void consumeNativePendingWidgetAction().then((pending) => {
        if (pending) {
          runWidgetActionNowOrQueue(pending);
        }
      });
    };

    checkPendingWidgetAction();
    const handleVisibilityCheck = () => {
      if (!document.hidden) {
        checkPendingWidgetAction();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityCheck);

    return () => {
      cleanupNative();
      document.removeEventListener('visibilitychange', handleVisibilityCheck);
    };
  }, [getActiveAudioEl, releaseAudioElement]);

  // Execute queued home-screen widget action once initial tracks hydrate
  useEffect(() => {
    if (allTracks.length === 0 || !pendingWidgetActionRef.current) return;
    const act = pendingWidgetActionRef.current;
    pendingWidgetActionRef.current = null;
    const timer = window.setTimeout(() => {
      if (act === 'play') {
        if (!isPlayingRef.current) {
          void togglePlayPauseRef.current();
        }
      } else if (act === 'next') {
        handleNextRef.current();
      } else if (act === 'prev') {
        handlePrevRef.current();
      }
    }, 60);
    return () => window.clearTimeout(timer);
  }, [allTracks.length]);

  const toggleFavorite = useCallback((trackId: string) => {
    setFavorites((prev) =>
      prev.includes(trackId) ? prev.filter((id) => id !== trackId) : [...prev, trackId]
    );
  }, []);

  const cycleRepeatMode = () => {
    setRepeatMode((prev) => (prev === 'all' ? 'one' : prev === 'one' ? 'off' : 'all'));
  };

  // Offline Download / Folder Scanning Handlers
  const mergeOfflineTracks = useCallback((incoming: Track[], folderName: string, isFinal = true) => {
    if (incoming.length === 0) {
      if (isFinal) {
        setOfflineMessage(`Không tìm thấy tệp nhạc nào trong "${folderName}".`);
      }
      return;
    }
    setOfflineTracks((prev) => {
      const byKey = new Map<string, number>();
      const next = [...prev];
      prev.forEach((t, idx) => byKey.set(`${t.fileName}:${t.fileSize}`, idx));
      for (const item of incoming) {
        const key = `${item.fileName}:${item.fileSize}`;
        const existingIdx = byKey.get(key);
        if (existingIdx !== undefined) {
          // Update stale proxy/blob URLs on re-scan while keeping list stable
          next[existingIdx] = {
            ...next[existingIdx],
            album: item.album || next[existingIdx].album,
            folderName: item.folderName || next[existingIdx].folderName,
            localObjectUrl: item.localObjectUrl || next[existingIdx].localObjectUrl,
            lanStreamUrl: item.lanStreamUrl || next[existingIdx].lanStreamUrl,
            coverUrl: item.coverUrl || next[existingIdx].coverUrl,
            lanCoverUrl: item.lanCoverUrl || next[existingIdx].lanCoverUrl,
            sampleRate: item.sampleRate || next[existingIdx].sampleRate,
            bitDepth: item.bitDepth || next[existingIdx].bitDepth,
            bitrateKbps: item.bitrateKbps || next[existingIdx].bitrateKbps,
            isLossless: item.isLossless ?? next[existingIdx].isLossless,
          };
        } else {
          byKey.set(key, next.length);
          next.push(item);
        }
      }
      return next;
    });
    setCurrentTrackId((prevId) => prevId || incoming[0].id);
    setLibrarySourceTab('offline');
    if (isFinal) {
      setOfflineMessage(`Đã quét nhanh ${incoming.length} bài hát từ "${folderName}".`);
    }
  }, []);

  const handleOfflineScanProgress = useCallback(
    (progress: OfflineScanProgress) => {
      if (progress.addedTracks.length > 0) {
        mergeOfflineTracks(progress.addedTracks, progress.folderName, false);
      }
      const batchHiRes = progress.addedTracks.filter((t) => isHiResAudio(t)).length;
      const batchLossless = progress.addedTracks.filter(
        (t) => t.isLossless || ['FLAC', 'WAV', 'ALAC', 'AIFF'].includes(t.format.toUpperCase())
      ).length;

      setOfflineScanStats((prev) => ({
        phase: progress.phase,
        folderName: progress.folderName,
        scanned: progress.scanned,
        total: progress.total,
        currentFileName: progress.currentFileName ?? prev?.currentFileName,
        hiResCount: (prev?.hiResCount || 0) + batchHiRes,
        losslessCount: (prev?.losslessCount || 0) + batchLossless,
      }));
    },
    [mergeOfflineTracks]
  );

  const handleScanDownloadsFolder = useCallback(async () => {
    setOfflineMessage('');
    setScanningOffline(true);
    setOfflineScanStats({
      phase: 'discovering',
      folderName: 'Download',
      scanned: 0,
      total: 0,
      hiResCount: 0,
      losslessCount: 0,
    });
    try {
      const { tracks: scanned, folderName } = await scanDirectoryWithPicker(
        handleOfflineScanProgress
      );
      mergeOfflineTracks(scanned, folderName, true);
    } catch (err) {
      // If user canceled directory picker, do nothing
      if (err instanceof DOMException && err.name === 'AbortError') {
        setOfflineScanStats(null);
        setScanningOffline(false);
        return;
      }
      // Fallback for iframe / Safari / mobile where showDirectoryPicker is restricted
      setOfflineScanStats(null);
      folderInputRef.current?.click();
    } finally {
      setScanningOffline(false);
    }
  }, [handleOfflineScanProgress, mergeOfflineTracks]);

  const handleJumpToPlayingInList = useCallback(() => {
    if (currentTrack) {
      if (
        offlineFormatFilter !== 'all' &&
        !matchesFormatFilter(currentTrack, offlineFormatFilter)
      ) {
        setOfflineFormatFilter('all');
      }
      const q = searchQuery.trim().toLowerCase();
      if (
        q &&
        !currentTrack.title.toLowerCase().includes(q) &&
        !currentTrack.artist.toLowerCase().includes(q) &&
        !currentTrack.album.toLowerCase().includes(q)
      ) {
        setSearchQuery('');
      }
      setJumpToTrackSignal({ trackId: currentTrack.id, seq: Date.now() });
    }
    setSettingsOpen(false);
    setActiveTab('offline');
  }, [currentTrack, offlineFormatFilter, searchQuery]);

  const handleJumpToPlayingInListRef = useRef(handleJumpToPlayingInList);
  handleJumpToPlayingInListRef.current = handleJumpToPlayingInList;
  const tvActionsRef = useRef({
    togglePlayPause,
    handleNext,
    handlePrev,
    isPlaying,
    currentTrack,
  });
  tvActionsRef.current = {
    togglePlayPause,
    handleNext,
    handlePrev,
    isPlaying,
    currentTrack,
  };

  useEffect(() => {
    let lastKeyboardNavMs = 0;

    const handleGlobalKeyDown = (ev: KeyboardEvent) => {
      if (
        ev.key === 'ArrowUp' ||
        ev.key === 'ArrowDown' ||
        ev.key === 'ArrowLeft' ||
        ev.key === 'ArrowRight' ||
        ev.key === 'Tab' ||
        ev.key === 'Enter'
      ) {
        lastKeyboardNavMs = Date.now();
      }

      const target = ev.target as HTMLElement | null;
      const isTextField = Boolean(
        target?.closest('input, textarea, select, [contenteditable="true"]')
      );

      if (ev.key === 'Escape' || ev.key === 'GoBack' || ev.key === 'BrowserBack') {
        if (openToolbarMenu || showVolumePopover || sleepModalOpen || castModalOpen || settingsOpen) {
          ev.preventDefault();
          setOpenToolbarMenu(null);
          setShowVolumePopover(false);
          setSleepModalOpen(false);
          setCastModalOpen(false);
          setSettingsOpen(false);
        }
        return;
      }

      if (isTextField) return;

      const actions = tvActionsRef.current;
      if (ev.key === 'MediaPlayPause') {
        if (actions.currentTrack) {
          ev.preventDefault();
          void actions.togglePlayPause();
        }
        return;
      }
      if (ev.key === 'MediaPlay') {
        if (actions.currentTrack && !actions.isPlaying) {
          ev.preventDefault();
          void actions.togglePlayPause();
        }
        return;
      }
      if (ev.key === 'MediaPause' || ev.key === 'MediaStop') {
        if (actions.currentTrack && actions.isPlaying) {
          ev.preventDefault();
          void actions.togglePlayPause();
        }
        return;
      }
      if (ev.key === 'MediaTrackNext') {
        ev.preventDefault();
        actions.handleNext();
        return;
      }
      if (ev.key === 'MediaTrackPrevious') {
        ev.preventDefault();
        actions.handlePrev();
        return;
      }
      if (
        (ev.key === ' ' || ev.code === 'Space') &&
        !target?.closest('button, a, [role="button"], [role="tab"], [role="option"], [role="menuitem"], [role="menuitemradio"], [tabindex="0"]')
      ) {
        if (actions.currentTrack) {
          ev.preventDefault();
          void actions.togglePlayPause();
        }
      }
    };

    const handleGlobalFocusIn = (ev: FocusEvent) => {
      if (Date.now() - lastKeyboardNavMs > 900) return;
      const target = ev.target as HTMLElement | null;
      if (!target || typeof target.scrollIntoView !== 'function') return;
      try {
        target.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
      } catch {
        target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    document.addEventListener('focusin', handleGlobalFocusIn);
    return () => {
      window.removeEventListener('keydown', handleGlobalKeyDown);
      document.removeEventListener('focusin', handleGlobalFocusIn);
    };
  }, [openToolbarMenu, showVolumePopover, sleepModalOpen, castModalOpen, settingsOpen]);

  const playerSwipeBlockedRef = useRef(false);
  playerSwipeBlockedRef.current =
    activeTab !== 'player' ||
    openToolbarMenu !== null ||
    showVolumePopover ||
    settingsOpen ||
    castModalOpen ||
    trackEditMode !== null ||
    sleepModalOpen;

  useEffect(() => {
    const el = playerSectionRef.current;
    if (!el) return;

    const gesture = {
      active: false,
      isMouse: false,
      startX: 0,
      startY: 0,
      lastY: 0,
      startTime: 0,
      locked: 'none' as 'none' | 'down' | 'cancel',
      lyricsEl: null as HTMLElement | null,
    };

    const isTargetBlocked = (target: EventTarget | null) => {
      const node = target as HTMLElement | null;
      if (!node) return false;
      if (
        node.closest(
          'input, textarea, select, [role="slider"], [role="menu"], [role="listbox"], [data-no-player-swipe="true"]'
        )
      ) {
        return true;
      }
      if (node.closest('button') && !node.closest('[data-lyrics-scroll="true"]')) {
        return true;
      }
      return false;
    };

    const resetState = () => {
      gesture.active = false;
      gesture.isMouse = false;
      gesture.locked = 'none';
      gesture.lyricsEl = null;
      setIsPlayerDragging(false);
      setPlayerDragY(0);
    };

    const onTouchStart = (e: TouchEvent) => {
      if (playerSwipeBlockedRef.current || e.touches.length !== 1) return;
      if (isTargetBlocked(e.target)) return;
      const node = e.target as HTMLElement | null;
      const lyricsEl = node?.closest('[data-lyrics-scroll="true"]') as HTMLElement | null;
      if (lyricsEl && lyricsEl.scrollTop > 2) return;
      const t = e.touches[0];
      gesture.active = true;
      gesture.isMouse = false;
      gesture.startX = t.clientX;
      gesture.startY = t.clientY;
      gesture.lastY = t.clientY;
      gesture.startTime = performance.now();
      gesture.locked = 'none';
      gesture.lyricsEl = lyricsEl;
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!gesture.active || gesture.isMouse || e.touches.length !== 1) return;
      const t = e.touches[0];
      const dx = t.clientX - gesture.startX;
      const dy = t.clientY - gesture.startY;
      gesture.lastY = t.clientY;

      if (gesture.locked === 'none') {
        if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
        if (dy > 0 && dy > Math.abs(dx) * 1.25) {
          if (gesture.lyricsEl && gesture.lyricsEl.scrollTop > 2) {
            gesture.locked = 'cancel';
            return;
          }
          gesture.locked = 'down';
          setIsPlayerDragging(true);
        } else {
          gesture.locked = 'cancel';
          return;
        }
      }

      if (gesture.locked === 'down') {
        if (e.cancelable) e.preventDefault();
        const rawDy = Math.max(0, dy);
        const damped = rawDy <= 90 ? rawDy : 90 + (rawDy - 90) * 0.35;
        setPlayerDragY(Math.min(150, damped));
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (!gesture.active || gesture.isMouse) return;
      const wasDown = gesture.locked === 'down';
      const rawDy = Math.max(0, gesture.lastY - gesture.startY);
      const elapsed = Math.max(1, performance.now() - gesture.startTime);
      const velocityY = rawDy / elapsed;
      resetState();
      if (wasDown && e.type === 'touchend') {
        if (rawDy >= 68 || (rawDy >= 32 && velocityY >= 0.42)) {
          handleJumpToPlayingInListRef.current();
        }
      }
    };

    const onMouseDown = (e: MouseEvent) => {
      if (e.button !== 0 || playerSwipeBlockedRef.current) return;
      if (isTargetBlocked(e.target)) return;
      const node = e.target as HTMLElement | null;
      const lyricsEl = node?.closest('[data-lyrics-scroll="true"]') as HTMLElement | null;
      if (lyricsEl && lyricsEl.scrollTop > 2) return;
      gesture.active = true;
      gesture.isMouse = true;
      gesture.startX = e.clientX;
      gesture.startY = e.clientY;
      gesture.lastY = e.clientY;
      gesture.startTime = performance.now();
      gesture.locked = 'none';
      gesture.lyricsEl = lyricsEl;
    };

    const onMouseMove = (e: MouseEvent) => {
      if (!gesture.active || !gesture.isMouse) return;
      const dx = e.clientX - gesture.startX;
      const dy = e.clientY - gesture.startY;
      gesture.lastY = e.clientY;

      if (gesture.locked === 'none') {
        if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
        if (dy > 0 && dy > Math.abs(dx) * 1.25) {
          if (gesture.lyricsEl && gesture.lyricsEl.scrollTop > 2) {
            gesture.locked = 'cancel';
            return;
          }
          gesture.locked = 'down';
          setIsPlayerDragging(true);
        } else {
          gesture.locked = 'cancel';
          return;
        }
      }

      if (gesture.locked === 'down') {
        const rawDy = Math.max(0, dy);
        const damped = rawDy <= 90 ? rawDy : 90 + (rawDy - 90) * 0.35;
        setPlayerDragY(Math.min(150, damped));
      }
    };

    const onMouseUp = () => {
      if (!gesture.active || !gesture.isMouse) return;
      const wasDown = gesture.locked === 'down';
      const rawDy = Math.max(0, gesture.lastY - gesture.startY);
      const elapsed = Math.max(1, performance.now() - gesture.startTime);
      const velocityY = rawDy / elapsed;
      resetState();
      if (wasDown && (rawDy >= 68 || (rawDy >= 32 && velocityY >= 0.42))) {
        handleJumpToPlayingInListRef.current();
      }
    };

    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd, { passive: true });
    el.addEventListener('touchcancel', onTouchEnd, { passive: true });
    el.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);

    return () => {
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
      el.removeEventListener('touchcancel', onTouchEnd);
      el.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, []);

  const handleFolderInputChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    setScanningOffline(true);
    setOfflineMessage('');
    const files = Array.from(fileList);
    const firstRel = (files[0] as File & { webkitRelativePath?: string }).webkitRelativePath || '';
    const folderName = firstRel.includes('/') ? firstRel.split('/')[0] : 'Thư mục trên máy';
    setOfflineScanStats({
      phase: 'scanning',
      folderName,
      scanned: 0,
      total: files.length,
      hiResCount: 0,
      losslessCount: 0,
    });
    try {
      const scanned = await filesToOfflineTracks(files, folderName, handleOfflineScanProgress);
      mergeOfflineTracks(scanned, folderName, true);
    } finally {
      setScanningOffline(false);
      e.target.value = '';
    }
  };

  const handleRefreshOffline = useCallback(async () => {
    setOfflineMessage('');
    setScanningOffline(true);
    try {
      const res = await refreshOfflineTracksLibrary(handleOfflineScanProgress);
      if (res.replacedAll) {
        setOfflineTracks((prev) => {
          const prevLyrics = new Map(
            prev.filter((t) => t.lyrics).map((t) => [`${t.fileName}:${t.fileSize}`, t.lyrics])
          );
          return res.tracks.map((t) => {
            const cachedLyrics = prevLyrics.get(`${t.fileName}:${t.fileSize}`);
            return cachedLyrics && !t.lyrics ? { ...t, lyrics: cachedLyrics } : t;
          });
        });
        setOfflineMessage(`Đã làm mới danh sách (${res.tracks.length} bài hát).`);
      } else if (res.tracks.length > 0) {
        mergeOfflineTracks(res.tracks, res.folderName, true);
        setOfflineMessage(`Đã làm mới danh sách (${res.tracks.length} bài hát).`);
      } else {
        setOfflineMessage('Đã kiểm tra danh sách nhạc trên máy.');
      }
    } catch {
      setOfflineMessage('Không thể làm mới danh sách. Hãy thử bấm "Quét nhạc".');
    } finally {
      setScanningOffline(false);
    }
  }, [handleOfflineScanProgress, mergeOfflineTracks]);

  const handleClearOffline = useCallback(() => {
    offlineTracksRef.current.forEach((t) => {
      if (t.localObjectUrl?.startsWith('blob:')) URL.revokeObjectURL(t.localObjectUrl);
      if (t.fallbackObjectUrl?.startsWith('blob:')) URL.revokeObjectURL(t.fallbackObjectUrl);
      if (t.coverUrl?.startsWith('blob:')) URL.revokeObjectURL(t.coverUrl);
    });
    setOfflineTracks([]);
    setOfflineScanStats(null);
    clearOfflineIdb().catch(() => {});
    setOfflineMessage('Đã xóa danh sách nhạc Offline tạm thời.');
  }, []);

  const glass3dEnabled = appearance.glass3dEnabled !== false;

  useEffect(() => {
    setUiSoundsEnabled(appearance.buttonSoundsEnabled !== false);
  }, [appearance.buttonSoundsEnabled]);

  useEffect(() => {
    setUiHapticsEnabled(appearance.hapticVibrateEnabled !== false);
  }, [appearance.hapticVibrateEnabled]);

  useEffect(() => {
    setUiMenuHapticsEnabled(appearance.menuHapticEnabled !== false);
  }, [appearance.menuHapticEnabled]);

  useEffect(() => {
    setUiHapticStyle(appearance.hapticVibrateStyle || 'standard');
  }, [appearance.hapticVibrateStyle]);

  useEffect(() => {
    return () => {
      if (diceShakeTimerRef.current !== null) {
        window.clearTimeout(diceShakeTimerRef.current);
      }
    };
  }, []);

  const shakeToNextEnabled = appearance.shakeToNextEnabled !== false;
  useEffect(() => {
    if (!shakeToNextEnabled || isAppHidden || typeof window === 'undefined') return;
    if (!('DeviceMotionEvent' in window)) return;

    let gx = 0;
    let gy = 0;
    let gz = 0;
    let initialized = false;
    let hitCount = 0;
    let firstHitAt = 0;
    let lastTriggeredAt = 0;

    const onDeviceMotion = (e: DeviceMotionEvent) => {
      const acc = e.accelerationIncludingGravity || e.acceleration;
      if (!acc) return;
      const x = Number(acc.x) || 0;
      const y = Number(acc.y) || 0;
      const z = Number(acc.z) || 0;

      if (!initialized) {
        gx = x;
        gy = y;
        gz = z;
        initialized = true;
        return;
      }

      if (e.accelerationIncludingGravity) {
        gx = 0.8 * gx + 0.2 * x;
        gy = 0.8 * gy + 0.2 * y;
        gz = 0.8 * gz + 0.2 * z;
      } else {
        gx = 0;
        gy = 0;
        gz = 0;
      }

      const mag = Math.hypot(x - gx, y - gy, z - gz);
      const now = performance.now();
      if (now - lastTriggeredAt < 1500) return;

      if (mag > 14.5) {
        if (now - firstHitAt > 480) {
          hitCount = 1;
          firstHitAt = now;
        } else {
          hitCount += 1;
        }
        if (hitCount >= 2) {
          hitCount = 0;
          lastTriggeredAt = now;
          handleShakeRandomNextRef.current();
        }
      }
    };

    window.addEventListener('devicemotion', onDeviceMotion);
    return () => {
      window.removeEventListener('devicemotion', onDeviceMotion);
    };
  }, [shakeToNextEnabled, isAppHidden]);

  const hasWallpaper = Boolean(appearance.wallpaperUrl);

  const surfaceStyle: CSSProperties = useMemo(() => {
    const rawRatio = Math.max(0.35, Math.min(1, appearance.surfaceOpacity / 100));
    const glassAlpha = glass3dEnabled
      ? Math.max(0.22, Math.min(0.92, rawRatio * 0.74))
      : rawRatio;
    const blurPx =
      !hasWallpaper || appearance.blurAmount <= 0
        ? 0
        : glass3dEnabled
          ? Math.max(10, Math.min(24, appearance.blurAmount || 18))
          : Math.max(0, Math.min(24, appearance.blurAmount));
    return {
      '--tnhac-surface-alpha': glassAlpha.toFixed(3),
      '--tnhac-blur': `${blurPx}px`,
    } as CSSProperties;
  }, [appearance.surfaceOpacity, appearance.blurAmount, glass3dEnabled, hasWallpaper]);

  const barSurfaceStyle: CSSProperties = useMemo(() => {
    const rawRatio = Math.max(0, Math.min(1, (appearance.barOpacity ?? 92) / 100));
    const glassAlpha = glass3dEnabled
      ? Math.max(0.12, Math.min(0.92, rawRatio * 0.78))
      : rawRatio;
    const blurPx =
      !hasWallpaper || appearance.blurAmount <= 0
        ? 0
        : glass3dEnabled
          ? Math.max(10, Math.min(24, appearance.blurAmount || 18))
          : Math.max(0, Math.min(24, appearance.blurAmount));
    return {
      '--tnhac-bar-alpha': glassAlpha.toFixed(3),
      '--tnhac-blur': `${blurPx}px`,
    } as CSSProperties;
  }, [appearance.barOpacity, appearance.blurAmount, glass3dEnabled, hasWallpaper]);

  const headerTickerLines = useMemo<MarqueeLine[]>(() => {
    if (chromecast.activeDevice?.name) {
      return [`Đang kết nối ${chromecast.activeDevice.name}`];
    }
    if (sync.connected && sync.roomCode) {
      return [`Đang nghe chung ${sync.roomCode}`];
    }
    const btLine: MarqueeLine | null = systemVolumeInfo?.isBluetooth
      ? {
          prefixText: 'Đang kết nối',
          icon: 'bluetooth',
          text: systemVolumeInfo.deviceName?.trim() || 'Bluetooth',
        }
      : null;
    if (appearance.marqueeTxtLines && appearance.marqueeTxtLines.length > 0) {
      return btLine ? [btLine, ...appearance.marqueeTxtLines] : appearance.marqueeTxtLines;
    }
    if (btLine) {
      return [btLine];
    }
    return ['Chúc các thầy nghe nhạc vui vẻ sinh đẻ nhiều'];
  }, [
    chromecast.activeDevice?.name,
    sync.connected,
    sync.roomCode,
    systemVolumeInfo?.isBluetooth,
    systemVolumeInfo?.deviceName,
    appearance.marqueeTxtLines,
  ]);

  const handleTracksUpdated = useCallback(
    (nextTracks: Track[], nextB2?: B2ConfigStatus) => {
      setTracks(nextTracks);
      if (nextB2) setB2Status(nextB2);
      if (nextTracks.length > 0 && !nextTracks.some((t) => t.id === currentTrackId)) {
        setCurrentTrackId(nextTracks[0].id);
      }
    },
    [currentTrackId]
  );

  const handleSelectTrackToPlay = useCallback(
    (track: Track) => {
      if (filteredLibraryTracks.some((t) => t.id === track.id)) {
        setPlaybackScope('library');
      } else {
        setPlaybackScope('all');
      }
      playTrack(track);
      setSettingsOpen(false);
      setActiveTab('player');
    },
    [filteredLibraryTracks, playTrack]
  );

  const handleSelectOfflineTrackToPlay = useCallback(
    (
      track: Track,
      sourceCoverRect?: DOMRect | null,
      coverSrc?: string,
      folderName?: string,
      sourceCoverImg?: HTMLImageElement | null
    ) => {
      const cleanFolder = folderName?.trim() || '';
      if (cleanFolder) {
        setPlaybackScope('folder');
        setPlaybackFolder(cleanFolder);
      } else {
        setPlaybackScope('offline');
        setPlaybackFolder('');
      }
      playTrack(track);
      setSettingsOpen(false);
      flyCoverToMiniPlayerWithGlow(sourceCoverRect, coverSrc, sourceCoverImg);
    },
    [playTrack]
  );

  const handleAdminLoginSuccess = useCallback((token: string, user: string) => {
    setAdminToken(token);
    setAdminUsername(user);
  }, []);

  const handleAdminLogout = useCallback(() => {
    setAdminToken(null);
    setAdminUsername(null);
  }, []);

  const onlineUsedBytes = useMemo(() => {
    if (b2Status.storage) return b2Status.storage.usedBytes;
    return tracks
      .filter((t) => t.source === 'b2')
      .reduce((sum, t) => sum + (Number(t.fileSize) || 0), 0);
  }, [b2Status.storage, tracks]);

  const onlineQuotaBytes = b2Status.storage?.quotaBytes || 10 * 1024 * 1024 * 1024;
  const onlineRemainingBytes = Math.max(0, onlineQuotaBytes - onlineUsedBytes);
  const isCatPawButton = (appearance.playButtonStyle || 'cat-paw') === 'cat-paw';
  const resolvedUiColor = resolveUiColor(appearance);
  const uiTheme = getUiThemePalette(resolvedUiColor);

  return (
    <div
      data-glass-3d={glass3dEnabled ? 'on' : 'off'}
      data-has-wallpaper={hasWallpaper ? 'on' : 'off'}
      style={{
        ...surfaceStyle,
        ...barSurfaceStyle,
        '--tnhac-accent-hex': uiTheme.accentHex,
        '--tnhac-accent-shadow': uiTheme.accentShadowRgba,
      } as CSSProperties}
      className={`relative min-h-screen ${uiTheme.appShell}`}
    >
      {/* Custom Background Wallpaper & White Veil Layer (static blur on img for 60fps UI) */}
      {appearance.wallpaperUrl && (
        <div className="fixed inset-0 z-0 pointer-events-none overflow-hidden">
          <img
            src={appearance.wallpaperUrl}
            alt="Ảnh nền trình nghe nhạc"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
            style={
              appearance.blurAmount > 0
                ? {
                    filter: `blur(${Math.min(18, appearance.blurAmount)}px)`,
                    transform: 'translate3d(0, 0, 0) scale(1.06)',
                  }
                : undefined
            }
          />
          <div
            className="absolute inset-0 transition-opacity duration-200"
            style={{
              backgroundColor: `rgba(255, 255, 255, ${appearance.whiteVeilOpacity / 100})`,
            }}
          />
        </div>
      )}

      {/* Primary HTML5 Audio Element (with WebAudio Spectrum/EQ) */}
      <audio
        ref={audioRef}
        crossOrigin="anonymous"
        preload="metadata"
        onTimeUpdate={(e) => {
          if (!useCorsFallback) pushCurrentTime(e.currentTarget.currentTime);
        }}
        onLoadedMetadata={(e) => {
          if (!useCorsFallback) {
            const d = e.currentTarget.duration;
            if (Number.isFinite(d) && d > 0) setDuration(d);
          }
        }}
        onEnded={() => {
          if (useCorsFallbackRef.current) return;
          handleTrackEndedRef.current();
        }}
        onError={(e) => {
          if (
            !useCorsFallbackRef.current &&
            (isPlayingRef.current || playAttemptIdRef.current > 0)
          ) {
            diagnoseFailureRef.current(e.currentTarget, false);
          }
        }}
      />

      {/* CORS-free Fallback Audio Element */}
      <audio
        ref={plainAudioRef}
        preload="metadata"
        onTimeUpdate={(e) => {
          if (useCorsFallback) pushCurrentTime(e.currentTarget.currentTime);
        }}
        onLoadedMetadata={(e) => {
          if (useCorsFallback) {
            const d = e.currentTarget.duration;
            if (Number.isFinite(d) && d > 0) setDuration(d);
          }
        }}
        onEnded={() => {
          if (!useCorsFallbackRef.current) return;
          handleTrackEndedRef.current();
        }}
        onError={(e) => {
          if (
            useCorsFallbackRef.current &&
            (isPlayingRef.current || playAttemptIdRef.current > 0)
          ) {
            diagnoseFailureRef.current(e.currentTarget, true);
          }
        }}
      />

      {/* Hidden input for offline folder scanning fallback */}
      <input
        ref={folderInputRef}
        type="file"
        webkitdirectory=""
        multiple
        accept="audio/*"
        onChange={handleFolderInputChange}
        className="sr-only"
      />

      {/* Main Content Shell */}
      <div className="relative z-10 h-[100dvh] flex flex-col overflow-hidden">
        {/* Centered Top Bar */}
        <header
          style={barSurfaceStyle}
          className="shrink-0 z-30 tnhac-glass-3d-bar border-b border-white/60"
        >
          <div className="tnhac-landscape-header-inner max-w-[1320px] mx-auto px-3 sm:px-6 h-14 sm:h-16 grid grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[minmax(0,1fr)_auto_auto] lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 sm:gap-3">
            {/* Brand: Cute Knitted Yarn Icon BEFORE "Trình Phát TNhạc" + Scrolling Ticker */}
            <div className="min-w-0 w-full flex items-center gap-2 sm:gap-2.5 justify-self-stretch">
              <button
                type="button"
                onClick={() => setActiveTab('player')}
                className={`inline-flex items-center gap-1.5 sm:gap-2 text-sm sm:text-base lg:text-lg font-extrabold tracking-tight whitespace-nowrap shrink-0 transition-colors ${uiTheme.brandBtn}`}
              >
                <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-full overflow-hidden bg-[#F5EFE2] border border-amber-200/80 shadow-xs flex items-center justify-center shrink-0">
                  <img
                    src={tnhacKnittedIcon}
                    alt="Biểu tượng đan len TNhac"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover scale-[1.08]"
                  />
                </span>
                <span>Trình Phát TNhạc</span>
              </button>

              <div className="flex-1 min-w-[64px] overflow-hidden">
                <MarqueeText
                  lines={headerTickerLines}
                  alwaysScroll
                  className={`text-xs sm:text-[13px] font-medium ${uiTheme.tickerText}`}
                />
              </div>
            </div>

            {/* Centered Nav Menu */}
            <nav
              aria-label="Điều hướng chính"
              className="hidden sm:inline-flex justify-self-center items-center gap-1 p-1 rounded-xl tnhac-glass-3d-sub"
            >
              <button
                type="button"
                onClick={() => {
                  setSettingsOpen(false);
                  setActiveTab('player');
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 lg:px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'player' && !settingsOpen ? uiTheme.navTabActive : uiTheme.navTabIdle
                }`}
              >
                <Disc3
                  className={`w-3.5 h-3.5 ${isPlaying ? 'motion-safe:animate-[spin_5s_linear_infinite]' : ''}`}
                />
                <span>Đang phát</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setSettingsOpen(false);
                  setActiveTab('library');
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 lg:px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'library' && !settingsOpen ? uiTheme.navTabActive : uiTheme.navTabIdle
                }`}
              >
                <ListMusic className="w-3.5 h-3.5" />
                <span>Nhạc Online</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setSettingsOpen(false);
                  setActiveTab('offline');
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 lg:px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'offline' && !settingsOpen ? uiTheme.navTabActive : uiTheme.navTabIdle
                }`}
              >
                <ListOrdered className="w-3.5 h-3.5" />
                <span>Danh sách</span>
              </button>
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className={`inline-flex items-center gap-1.5 px-2.5 lg:px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  settingsOpen || activeTab === 'admin' ? uiTheme.navTabActive : uiTheme.navTabIdle
                }`}
              >
                <Settings className="w-3.5 h-3.5" />
                <span>Cài đặt</span>
              </button>
            </nav>

            {/* Right Cast / Multi-device Sync Quick Button */}
            <div className="justify-self-end flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setCastModalOpen(true)}
                className={`inline-flex items-center gap-1.5 px-2.5 lg:px-3 py-1.5 text-xs font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0 ${
                  sync.connected || chromecast.activeDevice
                    ? uiTheme.castBtnActive
                    : uiTheme.castBtnIdle
                }`}
                title="Phát Chromecast hoặc đồng bộ nhiều thiết bị"
              >
                {sync.connected ? (
                  <>
                    <Users className={`w-3.5 h-3.5 ${uiTheme.castIcon}`} />
                    <span className="hidden md:inline">
                      Phòng {sync.roomCode} ({sync.peers.length})
                    </span>
                  </>
                ) : (
                  <>
                    <Cast className={`w-3.5 h-3.5 ${uiTheme.castIcon}`} />
                    <span
                      className={
                        chromecast.activeDevice
                          ? 'hidden md:inline max-w-[120px] truncate'
                          : 'hidden lg:inline max-w-[140px] truncate'
                      }
                    >
                      {chromecast.activeDevice ? chromecast.activeDevice.name : 'Cast / Nhiều máy'}
                    </span>
                  </>
                )}
              </button>
            </div>
          </div>
        </header>

        {/* Main Viewport */}
        <main
          className={`flex-1 min-h-0 max-w-[1320px] w-full mx-auto ${
            activeTab === 'player'
              ? 'tnhac-landscape-main-player px-2.5 sm:px-6 pt-2 pb-2 sm:py-3 flex flex-col overflow-y-auto'
              : activeTab === 'offline'
                ? isLandscapeScroll
                  ? 'tnhac-landscape-main-offline px-3 sm:px-6 pt-1 pb-5 sm:pt-1.5 sm:pb-6 overflow-y-auto'
                  : 'tnhac-landscape-main-offline px-2.5 sm:px-6 pt-1 pb-1 sm:pt-1.5 sm:pb-3 flex flex-col overflow-hidden'
                : 'px-4 sm:px-6 pt-4 pb-6 sm:py-6 overflow-y-auto'
          }`}
        >
          {/* Keep player mounted (hidden off-tab) for instant 0ms switch-back */}
          <div
            className={
              activeTab === 'player'
                ? `tnhac-landscape-player-wrap max-w-3xl mx-auto w-full flex-1 flex flex-col min-h-0 ${
                    diceShaking ? 'animate-tnhac-player-shake' : ''
                  }`
                : 'hidden'
            }
          >
              {/* Focal Stage: TTPod Spectrum & Player Controls */}
              <section
                ref={playerSectionRef}
                style={{
                  ...surfaceStyle,
                  transform: playerDragY > 0 ? `translate3d(0, ${playerDragY}px, 0)` : undefined,
                  opacity: playerDragY > 0 ? Math.max(0.62, 1 - playerDragY / 260) : undefined,
                }}
                className={`tnhac-landscape-player-section flex-1 min-h-0 rounded-2xl tnhac-glass-3d-panel p-2.5 sm:p-4 flex flex-col justify-between gap-2 sm:gap-2.5 overflow-x-hidden ${
                  isPlayerDragging ? '' : 'transition-[transform,opacity] duration-200 ease-out'
                }`}
              >
                {/* Top Compact Visualizer & EQ Single-Row Toolbar */}
                <div ref={toolbarRef} className="tnhac-landscape-player-toolbar flex items-center justify-between gap-2">
                  {/* Left Group: TTPod Single-Die Shake + Visualizer Mode */}
                  <div className="flex items-center gap-1.5 min-w-0">
                    <button
                      type="button"
                      disabled={playbackQueue.length === 0}
                      onClick={() => {
                        if (shakeToNextEnabled && typeof window !== 'undefined') {
                          const dm = window.DeviceMotionEvent as unknown as {
                            requestPermission?: () => Promise<'granted' | 'denied'>;
                          };
                          if (typeof dm?.requestPermission === 'function') {
                            dm.requestPermission().catch(() => {});
                          }
                        }
                        handleShakeRandomNext();
                      }}
                      aria-label="Lắc xúc xắc chuyển bài tiếp theo"
                      title={
                        shakeToNextEnabled
                          ? 'Lắc máy hoặc bấm xúc xắc để chuyển bài tiếp theo (TTPod)'
                          : 'Bấm xúc xắc để chuyển bài tiếp theo (đang tắt cảm biến lắc)'
                      }
                      className={`relative tnhac-btn-press inline-flex items-center justify-center w-8 h-8 rounded-lg shrink-0 disabled:opacity-45 ${
                        diceShaking ? uiTheme.toolbarBtnOpen : uiTheme.toolbarBtnIdle
                      }`}
                    >
                      {diceShaking && (
                        <span
                          aria-hidden="true"
                          className={`pointer-events-none absolute inset-0 rounded-lg border-2 border-current animate-tnhac-shake-ring ${uiTheme.toolbarIcon}`}
                        />
                      )}
                      <svg
                        viewBox="0 0 24 24"
                        fill="none"
                        aria-hidden="true"
                        className={`w-[18px] h-[18px] ${uiTheme.toolbarIcon} ${
                          diceShaking ? 'animate-tnhac-dice-shake' : ''
                        }`}
                      >
                        <g transform="rotate(-12 9.8 13.5)">
                          <rect
                            x="3.8"
                            y="7.5"
                            width="12"
                            height="12"
                            rx="2.6"
                            stroke="currentColor"
                            strokeWidth="1.9"
                          />
                          <circle cx="7.2" cy="10.9" r="1.05" fill="currentColor" />
                          <circle cx="9.8" cy="13.5" r="1.05" fill="currentColor" />
                          <circle cx="12.4" cy="16.1" r="1.05" fill="currentColor" />
                        </g>
                        <path
                          d="M13.2 4.3a8.2 8.2 0 0 1 7.3 7.6"
                          stroke="currentColor"
                          strokeWidth="1.9"
                          strokeLinecap="round"
                        />
                        <path
                          d="M18.1 10.1l2.4 2.3 2.1-2.5"
                          stroke="currentColor"
                          strokeWidth="1.9"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </button>

                    <div className="relative">
                      <button
                        type="button"
                        aria-haspopup="listbox"
                        aria-expanded={openToolbarMenu === 'visualizer'}
                        aria-label="Chọn kiểu sóng nhạc"
                        onClick={() => {
                          playUiSound('tap');
                          setOpenToolbarMenu((prev) =>
                            prev === 'visualizer' ? null : 'visualizer'
                          );
                        }}
                        className={`tnhac-btn-press inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap ${
                          openToolbarMenu === 'visualizer'
                            ? uiTheme.toolbarBtnOpen
                            : uiTheme.toolbarBtnIdle
                        }`}
                      >
                        <VisualizerModeIcon
                          mode={visualizerMode}
                          className={`w-3.5 h-3.5 shrink-0 ${uiTheme.toolbarIcon}`}
                        />
                        <span>
                          {VISUALIZER_OPTIONS.find((opt) => opt.id === visualizerMode)?.label ||
                            'Sóng cột'}
                        </span>
                        <ChevronDown
                          className={`w-3 h-3 transition-transform ${
                            openToolbarMenu === 'visualizer'
                              ? uiTheme.chevronOpen
                              : uiTheme.chevronIdle
                          }`}
                        />
                      </button>

                    {openToolbarMenu === 'visualizer' && (
                      <div
                        role="listbox"
                        aria-label="Kiểu sóng nhạc"
                        className="absolute left-0 top-full mt-1.5 z-30 min-w-[144px] max-h-[calc(100dvh-7rem)] overflow-y-auto rounded-xl tnhac-glass-3d-modal p-1"
                      >
                        {VISUALIZER_OPTIONS.map((opt) => {
                          const active = visualizerMode === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              role="option"
                              aria-selected={active}
                              onClick={() => {
                                playUiSound('select');
                                setVisualizerMode(opt.id);
                                setOpenToolbarMenu(null);
                              }}
                              className={`w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                                active ? uiTheme.menuItemActive : uiTheme.menuItemIdle
                              }`}
                            >
                              <span className="inline-flex items-center gap-2">
                                <VisualizerModeIcon
                                  mode={opt.id}
                                  className={`w-3.5 h-3.5 shrink-0 ${
                                    active ? uiTheme.menuIconActive : uiTheme.menuIconIdle
                                  }`}
                                />
                                <span>{opt.label}</span>
                              </span>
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

                  {/* Right Toolbar Group: Active Sleep Badge + Compact 5-Band EQ Selector + 3-dot Menu */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    {sleepTimer && (
                      <button
                        type="button"
                        onClick={() => {
                          playUiSound('tap');
                          handleOpenSleepModal();
                        }}
                        aria-label="Đang hẹn giờ ngủ"
                        title="Mở cài đặt hẹn giờ ngủ"
                        className="tnhac-btn-press inline-flex items-center gap-1 rounded-lg border border-indigo-300/80 bg-indigo-50/90 px-2 py-1 text-[11px] font-semibold text-indigo-700 whitespace-nowrap"
                      >
                        <Moon className="w-3 h-3 text-indigo-600 shrink-0" />
                        <span className="font-mono tabular-nums">
                          {sleepTimer.mode === 'tracks'
                            ? `${sleepTimer.remainingTracks} bài`
                            : formatSleepCountdownMs(sleepTimer.targetTimestampMs - sleepClockNow)}
                        </span>
                      </button>
                    )}

                    {/* Compact 5-Band EQ Selector */}
                    <div className="relative">
                      <button
                        type="button"
                        aria-haspopup="listbox"
                        aria-expanded={openToolbarMenu === 'eq'}
                        aria-label="Chọn chế độ âm thanh Equalizer"
                        onClick={() => {
                          playUiSound('tap');
                          setOpenToolbarMenu((prev) => (prev === 'eq' ? null : 'eq'));
                        }}
                        className={`tnhac-btn-press inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap ${
                          openToolbarMenu === 'eq'
                            ? uiTheme.toolbarBtnOpen
                            : uiTheme.toolbarBtnIdle
                        }`}
                      >
                        <EqPresetIcon
                          preset={eqPreset}
                          className={`w-3.5 h-3.5 shrink-0 ${
                            eqPreset === 'flat' ? uiTheme.menuIconIdle : uiTheme.toolbarIcon
                          }`}
                        />
                        <span>{EQ_PRESETS[eqPreset].label}</span>
                        <ChevronDown
                          className={`w-3 h-3 transition-transform ${
                            openToolbarMenu === 'eq' ? uiTheme.chevronOpen : uiTheme.chevronIdle
                          }`}
                        />
                      </button>

                      {openToolbarMenu === 'eq' && (
                        <div
                          role="listbox"
                          aria-label="Chế độ Equalizer"
                          className="absolute right-0 top-full mt-1.5 z-30 min-w-[148px] max-h-[calc(100dvh-7rem)] overflow-y-auto rounded-xl tnhac-glass-3d-modal p-1"
                        >
                          {(
                            Object.entries(EQ_PRESETS) as Array<
                              [EqPresetId, { label: string; gains: number[] }]
                            >
                          ).map(([id, preset]) => {
                            const active = eqPreset === id;
                            return (
                              <button
                                key={id}
                                type="button"
                                role="option"
                                aria-selected={active}
                                onClick={() => {
                                  playUiSound('select');
                                  setEqPreset(id);
                                  setOpenToolbarMenu(null);
                                }}
                                className={`w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                                  active ? uiTheme.menuItemActive : uiTheme.menuItemIdle
                                }`}
                              >
                                <span className="inline-flex items-center gap-2">
                                  <EqPresetIcon
                                    preset={id}
                                    className={`w-3.5 h-3.5 shrink-0 ${
                                      active ? uiTheme.menuIconActive : uiTheme.menuIconIdle
                                    }`}
                                  />
                                  <span>{preset.label}</span>
                                </span>
                                {active && (
                                  <Check className={`w-3.5 h-3.5 shrink-0 ${uiTheme.menuIconActive}`} />
                                )}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    <div className="relative">
                      <button
                        type="button"
                        aria-haspopup="menu"
                        aria-expanded={openToolbarMenu === 'trackMore'}
                        aria-label="Tùy chọn trình phát"
                        title="Tùy chọn bài hát, hẹn giờ ngủ & đóng ứng dụng"
                        onClick={() => {
                          playUiSound('tap');
                          setOpenToolbarMenu((prev) =>
                            prev === 'trackMore' ? null : 'trackMore'
                          );
                        }}
                        className={`tnhac-btn-press relative inline-flex items-center justify-center w-8 h-8 rounded-lg ${
                          openToolbarMenu === 'trackMore'
                            ? uiTheme.toolbarBtnOpen
                            : uiTheme.toolbarBtnIdle
                        }`}
                      >
                        <MoreVertical className="w-4 h-4" />
                        {sleepTimer && (
                          <span
                            aria-hidden="true"
                            className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-indigo-600"
                          />
                        )}
                      </button>

                      {openToolbarMenu === 'trackMore' && (
                        <div
                          role="menu"
                          aria-label="Tùy chọn trình phát"
                          className="absolute right-0 top-full mt-1.5 z-30 min-w-[208px] max-h-[calc(100dvh-7rem)] overflow-y-auto rounded-xl tnhac-glass-3d-modal p-1"
                        >
                          <button
                            type="button"
                            role="menuitem"
                            disabled={!currentTrack}
                            onClick={() => {
                              if (!currentTrack) return;
                              playUiSound('tap');
                              setOpenToolbarMenu(null);
                              setTrackEditMode('tag');
                            }}
                            className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-sky-50 hover:text-sky-700 disabled:opacity-40 disabled:pointer-events-none transition-colors text-left"
                          >
                            <Tag className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                            <span>Edit tag</span>
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            disabled={!currentTrack}
                            onClick={() => {
                              if (!currentTrack) return;
                              playUiSound('tap');
                              setOpenToolbarMenu(null);
                              setTrackEditMode('cover');
                            }}
                            className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-sky-50 hover:text-sky-700 disabled:opacity-40 disabled:pointer-events-none transition-colors text-left"
                          >
                            <Image className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                            <span>Ảnh cover bài hát</span>
                          </button>

                          <button
                            type="button"
                            role="menuitem"
                            disabled={!currentTrack}
                            onClick={() => {
                              if (!currentTrack) return;
                              playUiSound('tap');
                              setOpenToolbarMenu(null);
                              setVisualizerMode('lyrics');
                              setOpenLyricsCreatorSignal((prev) => ({
                                seq: (prev?.seq || 0) + 1,
                                trackId: currentTrack.id,
                              }));
                            }}
                            className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-sky-50 hover:text-sky-700 disabled:opacity-40 disabled:pointer-events-none transition-colors text-left"
                          >
                            <Captions className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                            <span>Tự tạo lời (offline)</span>
                          </button>

                          <div className="my-1 border-t border-slate-200/70" />

                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              playUiSound('tap');
                              handleOpenSleepModal();
                            }}
                            className={`w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-xs font-medium transition-colors text-left ${
                              sleepTimer
                                ? 'bg-indigo-50/85 text-indigo-700 font-semibold'
                                : 'text-slate-700 hover:bg-sky-50 hover:text-sky-700'
                            }`}
                          >
                            <span className="inline-flex items-center gap-2 min-w-0">
                              <Moon className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                              <span>Hẹn giờ ngủ</span>
                            </span>
                            {sleepTimer && (
                              <span className="text-[11px] font-mono tabular-nums text-indigo-600 shrink-0">
                                {sleepTimer.mode === 'tracks'
                                  ? `${sleepTimer.remainingTracks} bài`
                                  : sleepTimer.label}
                              </span>
                            )}
                          </button>

                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              playUiSound('tap');
                              void handleCloseApp();
                            }}
                            className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-rose-600 hover:bg-rose-50 transition-colors text-left"
                          >
                            <Power className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                            <span>Đóng ứng dụng</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Real-time TTPod Spectrum / Waveform / Karaoke Lyrics Stage */}
                <div className="tnhac-landscape-player-stage flex-1 min-h-[145px] sm:min-h-[210px] flex flex-col rounded-2xl tnhac-glass-3d-inner overflow-hidden">
                  <TTPodVisualizer
                    analyser={analyserState}
                    active={activeTab === 'player' && !isAppHidden}
                    isPlaying={isPlaying && activeTab === 'player' && !isAppHidden}
                    mode={visualizerMode}
                    track={currentTrack}
                    prevTrack={prevTrack}
                    nextTrack={nextTrack}
                    appearance={appearance}
                    trackTitle={currentTrack?.title || 'TNhac'}
                    audioBadge={currentAudioBadge}
                    currentTime={currentTime}
                    duration={duration}
                    getLiveCurrentTime={() => getActiveAudioEl()?.currentTime ?? currentTime}
                    onSeek={handleSeek}
                    onTogglePlay={togglePlayPause}
                    onRequestAnalyser={ensureAudioGraph}
                    onResolveAudioUrl={resolvePlayableStreamUrl}
                    lyrics={currentTrack?.lyrics}
                    lyricsSearchState={lyricsSearchState}
                    onSearchLyricsOnline={handleSearchLyricsOnline}
                    onUpdateLyrics={handleUpdateTrackLyrics}
                    onDeleteLyrics={handleDeleteTrackLyrics}
                    openLyricsCreatorSignal={openLyricsCreatorSignal}
                    onSwipePrev={handleSwipePrev}
                    onSwipeNext={handleNext}
                  />
                </div>

                {/* Centered Track Info + Single-Row 7 Transport Controls + Bottom Seekbar */}
                <div className="tnhac-landscape-player-controls shrink-0 min-w-0 w-full space-y-1.5 sm:space-y-2.5 pt-1.5 border-t border-slate-100">
                  {audioError && <p className="text-xs text-red-600 font-medium text-center">{audioError}</p>}

                  {/* Track Info Row: Volume on Left + Centered Title/Artist/Size */}
                  <div className="grid grid-cols-[36px_1fr_36px] sm:grid-cols-[44px_1fr_44px] items-center gap-1.5 sm:gap-2 px-1">
                    <div className="justify-self-start flex items-center shrink-0">
                      <div ref={volumePopoverRef} className="relative shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            playUiSound('tap');
                            setShowVolumePopover((v) => !v);
                          }}
                          aria-label={
                            muted
                              ? 'Bật âm thanh'
                              : systemVolumeInfo?.isBluetooth
                                ? `Âm lượng Bluetooth (${systemVolumeInfo.deviceName || 'Bluetooth'})`
                                : 'Âm lượng'
                          }
                          title={
                            systemVolumeInfo?.isBluetooth
                              ? `Bluetooth: ${systemVolumeInfo.deviceName || 'Đã kết nối'}`
                              : isCapacitorNative()
                                ? 'Âm lượng thiết bị'
                                : 'Âm lượng'
                          }
                          className={`tnhac-btn-press relative w-8 h-8 sm:w-10 sm:h-10 shrink-0 rounded-xl flex items-center justify-center ${
                            showVolumePopover || muted
                              ? uiTheme.speakerBtnActive
                              : systemVolumeInfo?.isBluetooth
                                ? uiTheme.speakerBtnBluetooth
                                : uiTheme.speakerBtnIdle
                          }`}
                        >
                          {muted || volume === 0 ? (
                            <VolumeX className={`w-4 h-4 ${uiTheme.speakerIconMuted}`} />
                          ) : systemVolumeInfo?.isBluetooth ? (
                            <Bluetooth className={`w-4 h-4 ${uiTheme.speakerIcon}`} />
                          ) : (
                            <Volume2 className={`w-4 h-4 ${uiTheme.speakerIcon}`} />
                          )}
                        </button>

                        {showVolumePopover && (
                          <div className="absolute bottom-full left-0 mb-2 z-30 flex flex-col gap-1.5 rounded-xl tnhac-glass-3d-modal px-3 py-2.5 min-w-[180px]">
                            {isCapacitorNative() && (
                              <div className="flex items-center justify-between gap-2 text-[11px] text-slate-600">
                                <span className="inline-flex items-center gap-1 font-medium truncate max-w-[125px]">
                                  {systemVolumeInfo?.isBluetooth ? (
                                    <>
                                      <Bluetooth className={`w-3 h-3 shrink-0 ${uiTheme.speakerIcon}`} />
                                      <span className={`truncate ${uiTheme.accentLink}`}>
                                        {systemVolumeInfo.deviceName || 'Bluetooth'}
                                      </span>
                                    </>
                                  ) : (
                                    <span>Âm lượng máy</span>
                                  )}
                                </span>
                                <span className="font-mono text-slate-500 shrink-0">
                                  {Math.round((muted ? 0 : volume) * 100)}%
                                </span>
                              </div>
                            )}
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  playUiSound('toggle');
                                  handleToggleMute();
                                }}
                                aria-label={muted ? 'Bật tiếng' : 'Tắt tiếng'}
                                className={`${uiTheme.speakerPopoverToggle} shrink-0`}
                              >
                                {muted || volume === 0 ? (
                                  <VolumeX className={`w-4 h-4 ${uiTheme.speakerIconMuted}`} />
                                ) : systemVolumeInfo?.isBluetooth ? (
                                  <Bluetooth className={`w-4 h-4 ${uiTheme.speakerIcon}`} />
                                ) : (
                                  <Volume2 className={`w-4 h-4 ${uiTheme.speakerIcon}`} />
                                )}
                              </button>
                              <input
                                type="range"
                                aria-label="Âm lượng"
                                min={0}
                                max={1}
                                step={0.02}
                                value={muted ? 0 : volume}
                                onPointerDown={handleVolumeSliderStart}
                                onTouchStart={handleVolumeSliderStart}
                                onMouseDown={handleVolumeSliderStart}
                                onChange={(e) => handleVolumeSliderChange(Number(e.target.value))}
                                onPointerUp={(e) =>
                                  handleVolumeSliderCommit(Number((e.target as HTMLInputElement).value))
                                }
                                onTouchEnd={(e) =>
                                  handleVolumeSliderCommit(Number((e.target as HTMLInputElement).value))
                                }
                                onMouseUp={(e) =>
                                  handleVolumeSliderCommit(Number((e.target as HTMLInputElement).value))
                                }
                                onKeyUp={(e) =>
                                  handleVolumeSliderCommit(Number((e.target as HTMLInputElement).value))
                                }
                                className="w-28 ttpod-range"
                              />
                              {!isCapacitorNative() && (
                                <span className="text-[11px] font-mono text-slate-500 w-8 text-right shrink-0">
                                  {Math.round((muted ? 0 : volume) * 100)}%
                                </span>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>

                    {currentTrack ? (
                      <div className="text-center space-y-0.5 px-1 min-w-0">
                        <MarqueeText
                          text={currentTrack.title}
                          center
                          className={`tnhac-landscape-track-title text-lg sm:text-2xl font-bold leading-tight ${uiTheme.heading}`}
                        />
                        {(() => {
                          const sourceLabel =
                            currentTrack.source === 'b2'
                              ? 'Backblaze B2'
                              : currentTrack.source === 'offline'
                                ? 'Em nặng'
                                : 'Máy chủ';
                          const trimmedArtist = (currentTrack.artist || '').trim();
                          const isGenericArtist =
                            !trimmedArtist ||
                            /^(nhạc trên máy|nghệ sĩ chưa rõ|nghệ sĩ chưa xác định|không rõ|unknown|unknown artist|thư mục download|tệp trên máy)$/i.test(
                              trimmedArtist
                            );
                          const displayArtist = isGenericArtist
                            ? 'Nghệ sĩ chưa xác định'
                            : trimmedArtist;
                          const shouldShowArtist =
                            isGenericArtist ||
                            displayArtist.toLowerCase() !== currentTrack.title.trim().toLowerCase();
                          return (
                            <div className="space-y-0.5 min-w-0">
                              {shouldShowArtist && (
                                <MarqueeText
                                  text={displayArtist}
                                  center
                                  className={`text-xs sm:text-sm font-medium ${uiTheme.subtitle}`}
                                />
                              )}
                              <p className={`text-xs truncate ${uiTheme.muted}`}>
                                {sourceLabel}
                                <span aria-hidden="true"> · </span>
                                <span className="font-mono">
                                  {formatFileSize(currentTrack.fileSize)}
                                </span>
                              </p>
                            </div>
                          );
                        })()}
                      </div>
                    ) : (
                      <div className={`py-2 text-center text-sm ${uiTheme.muted}`}>
                        Chưa có bài hát nào trong thư viện.
                      </div>
                    )}

                    <div aria-hidden="true" />
                  </div>

                  {/* Progress Seekbar above Transport Row */}
                  <div
                    data-no-player-swipe="true"
                    className="flex items-end gap-1.5 sm:gap-3 pt-0.5 min-w-0 w-full"
                  >
                    <span className={`text-[11px] sm:text-xs font-mono w-9 sm:w-11 shrink-0 text-right pb-0.5 tabular-nums ${uiTheme.timeText}`}>
                      {formatTime(currentTime)}
                    </span>
                    <MarioSeekbar
                      currentTime={currentTime}
                      duration={duration}
                      isPlaying={isPlaying && activeTab === 'player'}
                      isEnded={trackEnded}
                      hasTrack={Boolean(currentTrack)}
                      seekbarStyle={appearance.seekbarMarioStyle}
                      uiColor={resolvedUiColor}
                      onSeek={handleSeek}
                    />
                    <span className={`text-[11px] sm:text-xs font-mono w-9 sm:w-11 shrink-0 pb-0.5 tabular-nums ${uiTheme.timeText}`}>
                      {formatTime(duration)}
                    </span>
                  </div>

                  {/* Centered Single Transport Row */}
                  <div className="tnhac-landscape-transport-row relative flex items-center justify-center gap-0.5 min-[360px]:gap-1 sm:gap-2.5 pt-0.5 min-w-0 w-full flex-nowrap">
                    <button
                      type="button"
                      onClick={() => {
                        playUiSound('toggle');
                        setShuffle((v) => !v);
                      }}
                      aria-label="Phát ngẫu nhiên"
                      className={`tnhac-btn-press tnhac-landscape-ctrl-btn w-[30px] h-[30px] min-[360px]:w-8 min-[360px]:h-8 sm:w-10 sm:h-10 shrink-0 rounded-xl flex items-center justify-center ${
                        shuffle ? uiTheme.ctrlActive : uiTheme.ctrlIdle
                      }`}
                    >
                      <Shuffle className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        playUiSound('toggle');
                        cycleRepeatMode();
                      }}
                      aria-label="Chế độ lặp lại"
                      className={`tnhac-btn-press tnhac-landscape-ctrl-btn w-[30px] h-[30px] min-[360px]:w-8 min-[360px]:h-8 sm:w-10 sm:h-10 shrink-0 rounded-xl flex items-center justify-center ${
                        repeatMode !== 'off' ? uiTheme.ctrlActive : uiTheme.ctrlIdle
                      }`}
                      title={
                        repeatMode === 'all'
                          ? 'Lặp tất cả'
                          : repeatMode === 'one'
                            ? 'Lặp 1 bài'
                            : 'Không lặp'
                      }
                    >
                      {repeatMode === 'one' ? (
                        <Repeat1 className="w-4 h-4" />
                      ) : (
                        <Repeat className="w-4 h-4" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        playUiSound('prev');
                        handlePrev();
                      }}
                      aria-label="Bài trước"
                      className={
                        isCatPawButton
                          ? 'tnhac-btn-paw-ctrl-press tnhac-landscape-ctrl-btn w-8 h-8 min-[360px]:w-9 min-[360px]:h-9 sm:w-11 sm:h-11 shrink-0 aspect-square rounded-full border border-pink-200/95 bg-rose-50 flex items-center justify-center shadow-[0_3px_10px_-3px_rgba(244,114,182,0.34)] overflow-hidden p-0'
                          : 'tnhac-btn-press tnhac-landscape-ctrl-btn w-[30px] h-[30px] min-[360px]:w-8 min-[360px]:h-8 sm:w-10 sm:h-10 shrink-0 rounded-xl flex items-center justify-center text-slate-700 hover:bg-slate-100'
                      }
                    >
                      {isCatPawButton ? (
                        <CatPawStepIcon direction="prev" />
                      ) : (
                        <SkipBack className="w-5 h-5" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        playUiSound(isPlaying ? 'pause' : 'play');
                        togglePlayPause();
                      }}
                      aria-label={isPlaying ? 'Tạm dừng' : 'Phát nhạc'}
                      disabled={!currentTrack}
                      className={
                        isCatPawButton
                          ? 'tnhac-btn-paw-press tnhac-landscape-play-btn w-11 h-11 min-[360px]:w-12 min-[360px]:h-12 sm:w-14 sm:h-14 shrink-0 aspect-square rounded-full border border-pink-300/90 bg-rose-50 disabled:opacity-50 flex items-center justify-center shadow-[0_4px_14px_-3px_rgba(244,114,182,0.42)] mx-0.5 sm:mx-1 overflow-hidden p-0'
                          : `tnhac-btn-play-press tnhac-landscape-play-btn w-10 h-10 min-[360px]:w-11 min-[360px]:h-11 sm:w-14 sm:h-14 shrink-0 aspect-square rounded-full ${uiTheme.solidBtn} text-white disabled:opacity-50 flex items-center justify-center shadow-sm mx-0.5 sm:mx-1`
                      }
                    >
                      {isCatPawButton ? (
                        <CatPawPlayIcon isPlaying={isPlaying} />
                      ) : isPlaying ? (
                        <Pause className="w-5 h-5 sm:w-6 sm:h-6" />
                      ) : (
                        <Play className="w-5 h-5 sm:w-6 sm:h-6 ml-0.5" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        playUiSound('next');
                        handleNext();
                      }}
                      aria-label="Bài tiếp theo"
                      className={
                        isCatPawButton
                          ? 'tnhac-btn-paw-ctrl-press tnhac-landscape-ctrl-btn w-8 h-8 min-[360px]:w-9 min-[360px]:h-9 sm:w-11 sm:h-11 shrink-0 aspect-square rounded-full border border-pink-200/95 bg-rose-50 flex items-center justify-center shadow-[0_3px_10px_-3px_rgba(244,114,182,0.34)] overflow-hidden p-0'
                          : 'tnhac-btn-press tnhac-landscape-ctrl-btn w-[30px] h-[30px] min-[360px]:w-8 min-[360px]:h-8 sm:w-10 sm:h-10 shrink-0 rounded-xl flex items-center justify-center text-slate-700 hover:bg-slate-100'
                      }
                    >
                      {isCatPawButton ? (
                        <CatPawStepIcon direction="next" />
                      ) : (
                        <SkipForward className="w-5 h-5" />
                      )}
                    </button>

                    <button
                      type="button"
                      disabled={!currentTrack}
                      onClick={() => {
                        if (currentTrack) {
                          const wasFav = favorites.includes(currentTrack.id);
                          playUiSound(wasFav ? 'tap' : 'favorite');
                          toggleFavorite(currentTrack.id);
                        }
                      }}
                      aria-label={
                        currentTrack && favorites.includes(currentTrack.id)
                          ? 'Bỏ yêu thích'
                          : 'Thêm vào yêu thích'
                      }
                      className={`tnhac-btn-press tnhac-landscape-ctrl-btn w-[30px] h-[30px] min-[360px]:w-8 min-[360px]:h-8 sm:w-10 sm:h-10 shrink-0 rounded-xl flex items-center justify-center disabled:opacity-40 ${
                        currentTrack && favorites.includes(currentTrack.id)
                          ? 'text-rose-600 bg-rose-50 shadow-2xs'
                          : uiTheme.favIdle
                      }`}
                    >
                      <Heart
                        key={currentTrack && favorites.includes(currentTrack.id) ? 'fav-on' : 'fav-off'}
                        className={`w-4 h-4 ${
                          currentTrack && favorites.includes(currentTrack.id)
                            ? 'fill-rose-500 animate-tnhac-heart-pop'
                            : ''
                        }`}
                      />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        playUiSound('tap');
                        handleJumpToPlayingInList();
                      }}
                      aria-label="Danh sách đang phát"
                      title="Mở bài đang phát trong Danh sách"
                      className={`tnhac-btn-press tnhac-landscape-ctrl-btn w-[30px] h-[30px] min-[360px]:w-8 min-[360px]:h-8 sm:w-10 sm:h-10 shrink-0 rounded-xl flex items-center justify-center ${uiTheme.ctrlIdle}`}
                    >
                      <ListMusic className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </section>
          </div>

          <Suspense
            fallback={
              <div className="py-10 text-center text-xs text-slate-400">
                Đang tải...
              </div>
            }
          >
            {(visitedTabs.library || activeTab === 'library') && (
              <div className={activeTab === 'library' ? '' : 'hidden'}>
                <LibraryPanel
                  isActive={activeTab === 'library' && !isAppHidden}
                  surfaceStyle={surfaceStyle}
                  allTracksCount={allTracks.length}
                  onlineTracksCount={tracks.length}
                  offlineTracksCount={offlineTracks.length}
                  filteredLibraryTracks={filteredLibraryTracks}
                  currentTrackId={currentTrack?.id}
                  b2Status={b2Status}
                  onlineUsedBytes={onlineUsedBytes}
                  onlineQuotaBytes={onlineQuotaBytes}
                  onlineRemainingBytes={onlineRemainingBytes}
                  librarySourceTab={librarySourceTab}
                  onLibrarySourceTabChange={setLibrarySourceTab}
                  searchQuery={searchQuery}
                  onSearchQueryChange={setSearchQuery}
                  formatFilter={formatFilter}
                  onFormatFilterChange={setFormatFilter}
                  formatOptions={FORMAT_FILTER_OPTIONS}
                  offlineFormatOptions={OFFLINE_FORMAT_FILTER_OPTIONS}
                  offlineMessage={offlineMessage}
                  scanningOffline={scanningOffline}
                  offlineScanStats={offlineScanStats}
                  appearance={appearance}
                  onScanDownloadsFolder={handleScanDownloadsFolder}
                  onClearOffline={handleClearOffline}
                  onSelectTrackToPlay={handleSelectTrackToPlay}
                />
              </div>
            )}

            {(visitedTabs.offline || activeTab === 'offline') && (
              <div
                className={
                  activeTab === 'offline'
                    ? isLandscapeScroll
                      ? ''
                      : 'flex-1 min-h-0 flex flex-col'
                    : 'hidden'
                }
              >
                <OfflinePanel
                  isActive={activeTab === 'offline' && !isAppHidden}
                  surfaceStyle={surfaceStyle}
                  offlineTracks={offlineTracks}
                  filteredOfflineTracks={filteredOfflineTracks}
                  currentTrackId={currentTrack?.id}
                  searchQuery={searchQuery}
                  onSearchQueryChange={setSearchQuery}
                  formatFilter={offlineFormatFilter}
                  onFormatFilterChange={setOfflineFormatFilter}
                  offlineFormatOptions={OFFLINE_FORMAT_FILTER_OPTIONS}
                  sortBy={offlineSortBy}
                  onSortChange={setOfflineSortBy}
                  offlineMessage={offlineMessage}
                  scanningOffline={scanningOffline}
                  offlineScanStats={offlineScanStats}
                  appearance={appearance}
                  jumpToTrack={jumpToTrackSignal}
                  onScanDownloadsFolder={handleScanDownloadsFolder}
                  onRefreshOffline={handleRefreshOffline}
                  onSelectTrackToPlay={handleSelectOfflineTrackToPlay}
                />
              </div>
            )}

            {activeTab === 'admin' && (
              <AdminPanel
                adminToken={adminToken}
                adminUsername={adminUsername}
                tracks={tracks}
                b2Status={b2Status}
                surfaceStyle={surfaceStyle}
                onLoginSuccess={handleAdminLoginSuccess}
                onLogout={handleAdminLogout}
                onTracksUpdated={handleTracksUpdated}
                onSelectTrackToPlay={handleSelectTrackToPlay}
                onServerUrlUpdated={fetchTracks}
              />
            )}
          </Suspense>
        </main>

        {/* Compact Mini Transport Bar when browsing Library, Offline, or Admin */}
        {activeTab !== 'player' &&
          currentTrack &&
          (appearance.knittedWidgetEnabled !== false ? (
            <KnittedPlayerWidget
              variant="bar"
              track={currentTrack}
              appearance={appearance}
              isPlaying={isPlaying}
              currentTime={currentTime}
              duration={duration}
              dockedInline
              suspended={isAppHidden}
              onTogglePlay={togglePlayPause}
              onPrev={handlePrev}
              onNext={handleNext}
              onOpenPlayer={handleOpenPlayer}
            />
          ) : (
            <div
              style={barSurfaceStyle}
              className="shrink-0 w-full relative z-30 tnhac-glass-3d-docked-bar"
            >
              <div className="tnhac-landscape-mini-bar-inner max-w-[1320px] mx-auto px-3 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-4">
                <button
                  type="button"
                  onClick={(e) => {
                    playUiSound('tap');
                    triggerSpringGlowTap(e.currentTarget, 'bar');
                    setActiveTab('player');
                  }}
                  className="tnhac-mini-info-press flex items-center gap-3 min-w-0 flex-1 text-left rounded-xl px-1.5 py-1 -ml-1.5"
                >
                  <div
                    data-mini-player-cover="true"
                    className="tnhac-landscape-mini-cover relative w-10 h-10 rounded-lg border border-white/75 shrink-0 bg-white/60 overflow-hidden"
                  >
                    <TrackCoverImage
                      track={currentTrack}
                      appearance={appearance}
                      alt={currentTrack.title}
                      variant="list"
                      suspended={isAppHidden}
                      className="w-full h-full object-cover rounded-lg"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        data-mini-disc="true"
                        aria-hidden="true"
                        className={`inline-flex items-center justify-center w-4 h-4 rounded-full border border-white/85 bg-white/65 shadow-2xs overflow-hidden shrink-0 ${
                          isPlaying ? 'animate-tnhac-disc-oscillate' : ''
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
                        text={currentTrack.title}
                        className={`min-w-0 text-sm font-semibold ${uiTheme.heading}`}
                      />
                      <MiniPlayerWaveform
                        active={isPlaying}
                        activeColorClass={uiTheme.miniWaveActive}
                        className="ml-0.5 shrink-0"
                      />
                    </div>
                    <p className={`text-xs truncate ${uiTheme.muted}`}>
                      {!currentTrack.artist?.trim() ||
                      /^(nhạc trên máy|nghệ sĩ chưa rõ|không rõ|unknown|unknown artist|thư mục download|tệp trên máy)$/i.test(
                        currentTrack.artist.trim()
                      )
                        ? 'Nghệ sĩ chưa xác định'
                        : currentTrack.artist}
                    </p>
                  </div>
                </button>

                <div className="flex items-center gap-2 shrink-0">
                  <span className={`hidden sm:inline text-xs font-mono mr-2 ${uiTheme.muted}`}>
                    {formatTime(currentTime)} / {formatTime(duration)}
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      playUiSound('prev');
                      triggerSpringGlowTap(e.currentTarget, 'button');
                      handlePrev();
                    }}
                    aria-label="Bài trước"
                    className={
                      isCatPawButton
                        ? 'tnhac-btn-paw-ctrl-press w-8 h-8 shrink-0 aspect-square rounded-full border border-pink-300/85 bg-rose-50/90 flex items-center justify-center shadow-[0_2px_7px_-2px_rgba(244,114,182,0.34)] overflow-hidden p-0'
                        : 'tnhac-btn-press p-2 rounded-xl text-slate-700 hover:text-slate-950'
                    }
                  >
                    {isCatPawButton ? (
                      <CatPawStepIcon direction="prev" />
                    ) : (
                      <SkipBack className="w-4 h-4" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      playUiSound(isPlaying ? 'pause' : 'play');
                      triggerSpringGlowTap(e.currentTarget, 'play');
                      togglePlayPause();
                    }}
                    aria-label={isPlaying ? 'Tạm dừng' : 'Phát nhạc'}
                    className={
                      isCatPawButton
                        ? 'tnhac-btn-paw-press w-10 h-10 shrink-0 aspect-square rounded-full border border-pink-300/90 bg-rose-50 flex items-center justify-center shadow-[0_3px_10px_-2px_rgba(244,114,182,0.4)] overflow-hidden p-0'
                        : `tnhac-btn-play-press w-9 h-9 shrink-0 aspect-square rounded-full ${uiTheme.solidBtn} text-white flex items-center justify-center shadow-sm`
                    }
                  >
                    {isCatPawButton ? (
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
                      handleNext();
                    }}
                    aria-label="Bài tiếp theo"
                    className={
                      isCatPawButton
                        ? 'tnhac-btn-paw-ctrl-press w-8 h-8 shrink-0 aspect-square rounded-full border border-pink-300/85 bg-rose-50/90 flex items-center justify-center shadow-[0_2px_7px_-2px_rgba(244,114,182,0.34)] overflow-hidden p-0'
                        : 'tnhac-btn-press p-2 rounded-xl text-slate-700 hover:text-slate-950'
                    }
                  >
                    {isCatPawButton ? (
                      <CatPawStepIcon direction="next" />
                    ) : (
                      <SkipForward className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>
            </div>
          ))}

        {/* TApp-style Bottom Tab Bar on Mobile */}
        <nav
          ref={bottomNavRef}
          style={barSurfaceStyle}
          aria-label="Thanh tab ứng dụng"
          className="tnhac-landscape-bottom-nav sm:hidden relative shrink-0 z-40 h-14 tnhac-glass-3d-bar border-t border-white/70 grid grid-cols-4 overflow-hidden"
        >
          <span
            aria-hidden="true"
            style={{ transform: `translate3d(${activeBottomTabIdx * 100}%, 0, 0)` }}
            className="pointer-events-none absolute top-0 left-0 w-1/4 flex justify-center transition-transform duration-300 ease-[cubic-bezier(0.34,1.35,0.64,1)]"
          >
            <span className={`h-[2.5px] w-10 rounded-b-full ${uiTheme.bottomTabIndicator}`} />
          </span>
          <button
            type="button"
            data-bottom-tab-idx="0"
            onClick={() => {
              playUiSound('tap');
              setSettingsOpen(false);
              setActiveTab('player');
            }}
            className={`[-webkit-tap-highlight-color:transparent] transition-colors flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
              activeTab === 'player' && !settingsOpen
                ? uiTheme.bottomTabActive
                : uiTheme.bottomTabIdle
            }`}
          >
            <span
              data-bottom-tab-icon="true"
              className={`inline-flex transition-transform duration-200 ${
                activeTab === 'player' && !settingsOpen ? 'scale-105' : 'scale-100'
              }`}
            >
              <Disc3
                className={`w-4 h-4 ${isPlaying ? 'motion-safe:animate-[spin_5s_linear_infinite]' : ''}`}
              />
            </span>
            <span
              data-bottom-tab-label="true"
              className={`inline-block transition-transform duration-200 ${
                activeTab === 'player' && !settingsOpen ? 'scale-[1.06]' : 'scale-95'
              }`}
            >
              Đang phát
            </span>
          </button>
          <button
            type="button"
            data-bottom-tab-idx="1"
            onClick={() => {
              playUiSound('tap');
              setSettingsOpen(false);
              setActiveTab('library');
            }}
            className={`[-webkit-tap-highlight-color:transparent] transition-colors flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
              activeTab === 'library' && !settingsOpen
                ? uiTheme.bottomTabActive
                : uiTheme.bottomTabIdle
            }`}
          >
            <span
              data-bottom-tab-icon="true"
              className={`inline-flex transition-transform duration-200 ${
                activeTab === 'library' && !settingsOpen ? 'scale-105' : 'scale-100'
              }`}
            >
              <ListMusic className="w-4 h-4" />
            </span>
            <span
              data-bottom-tab-label="true"
              className={`inline-block transition-transform duration-200 ${
                activeTab === 'library' && !settingsOpen ? 'scale-[1.06]' : 'scale-95'
              }`}
            >
              Nhạc Online
            </span>
          </button>
          <button
            type="button"
            data-bottom-tab-idx="2"
            onClick={() => {
              playUiSound('tap');
              setSettingsOpen(false);
              setActiveTab('offline');
            }}
            className={`[-webkit-tap-highlight-color:transparent] transition-colors flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
              activeTab === 'offline' && !settingsOpen
                ? uiTheme.bottomTabActive
                : uiTheme.bottomTabIdle
            }`}
          >
            <span
              data-bottom-tab-icon="true"
              className={`inline-flex transition-transform duration-200 ${
                activeTab === 'offline' && !settingsOpen ? 'scale-105' : 'scale-100'
              }`}
            >
              <ListOrdered className="w-4 h-4" />
            </span>
            <span
              data-bottom-tab-label="true"
              className={`inline-block transition-transform duration-200 ${
                activeTab === 'offline' && !settingsOpen ? 'scale-[1.06]' : 'scale-95'
              }`}
            >
              Danh sách
            </span>
          </button>
          <button
            type="button"
            data-bottom-tab-idx="3"
            onClick={() => {
              playUiSound('tap');
              setSettingsOpen((prev) => !prev);
            }}
            className={`[-webkit-tap-highlight-color:transparent] transition-colors flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
              settingsOpen || activeTab === 'admin'
                ? uiTheme.bottomTabActive
                : uiTheme.bottomTabIdle
            }`}
          >
            <span
              data-bottom-tab-icon="true"
              className={`inline-flex transition-transform duration-200 ${
                settingsOpen || activeTab === 'admin' ? 'scale-105' : 'scale-100'
              }`}
            >
              <Settings className="w-4 h-4" />
            </span>
            <span
              data-bottom-tab-label="true"
              className={`inline-block transition-transform duration-200 ${
                settingsOpen || activeTab === 'admin' ? 'scale-[1.06]' : 'scale-95'
              }`}
            >
              Cài đặt
            </span>
          </button>
        </nav>
      </div>

      {/* Cài đặt Drawer (lazy-loaded & mounted only when open) */}
      {settingsOpen && (
        <Suspense fallback={null}>
          <AppearanceDrawer
            open={settingsOpen}
            onClose={handleCloseSettings}
            settings={appearance}
            onChange={setAppearance}
            adminAuthenticated={Boolean(adminToken)}
            adminUsername={adminUsername}
            b2Status={b2Status}
            onOpenAdmin={handleOpenAdminFromSettings}
            currentTrack={currentTrack}
            isPlaying={isPlaying}
            getLiveCurrentTime={getLiveCurrentTime}
            duration={duration}
            onTogglePlay={togglePlayPause}
            onPrev={handlePrev}
            onNext={handleNext}
          />
        </Suspense>
      )}

      {/* Track Tag / Cover Edit Modal (lazy-loaded) */}
      {trackEditMode && currentTrack && (
        <Suspense fallback={null}>
          <TrackEditModal
            open={Boolean(trackEditMode)}
            mode={trackEditMode}
            track={currentTrack}
            appearance={appearance}
            onClose={() => setTrackEditMode(null)}
            onModeChange={setTrackEditMode}
            onSave={handleSaveTrackMetadata}
          />
        </Suspense>
      )}

      {/* Chromecast & Multi-device Wi-Fi Sync Modal (lazy-loaded & mounted only when open) */}
      {castModalOpen && (
        <Suspense fallback={null}>
          <CastModal
            open={castModalOpen}
            onClose={() => setCastModalOpen(false)}
            currentTrack={currentTrack}
            castDevices={chromecast.devices}
            castScanning={chromecast.scanning}
            castSending={chromecast.casting}
            castActiveDevice={chromecast.activeDevice}
            castStatus={chromecast.castStatus}
            castAutoNext={chromecast.autoNext}
            onChangeCastAutoNext={chromecast.setAutoNext}
            castMessage={chromecast.castMessage}
            castError={chromecast.castError}
            onScanCast={chromecast.scanDevices}
            onOpenSystemCastChooser={() => {
              if (!currentTrack) return;
              releaseAudioElement(audioRef.current);
              releaseAudioElement(plainAudioRef.current);
              const resumePos =
                currentTime > 1 && duration > 0 && currentTime < duration - 2 ? currentTime : 0;
              void chromecast.openSystemCastChooser(currentTrack, resumePos);
            }}
            onCastDevice={(dev) => {
              if (!currentTrack) return;
              releaseAudioElement(audioRef.current);
              releaseAudioElement(plainAudioRef.current);
              const resumePos =
                currentTime > 1 && duration > 0 && currentTime < duration - 2 ? currentTime : 0;
              void chromecast.castTrack(dev, currentTrack, resumePos);
            }}
            onControlCast={chromecast.controlPlayback}
            onPrevTrack={handlePrev}
            onNextTrack={handleNext}
            deviceName={sync.deviceName}
            onChangeDeviceName={sync.setDeviceName}
            syncConnected={sync.connected}
            syncConnecting={sync.connecting}
            syncRoomCode={sync.roomCode}
            syncRole={sync.role}
            syncPeers={sync.peers}
            syncRttMs={sync.rttMs}
            syncError={sync.syncError}
            syncModeLabel={sync.syncModeLabel}
            discoveredLanRooms={sync.discoveredLanRooms}
            onRefreshLanRooms={sync.refreshLanRooms}
            onJoinSyncRoom={sync.joinRoom}
            onLeaveSyncRoom={sync.leaveRoom}
            p2pStatus={p2p.p2pStatus}
            p2pProgress={p2p.p2pProgress}
            p2pMessage={p2p.p2pMessage}
          />
        </Suspense>
      )}

      {/* Sleep Timer Modal */}
      {sleepModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-900/35 backdrop-blur-[2px] overflow-y-auto"
          onClick={() => setSleepModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Hẹn giờ ngủ"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl tnhac-glass-3d-modal overflow-hidden flex flex-col max-h-[calc(100dvh-1rem)] sm:max-h-[90dvh]"
          >
            <div className="shrink-0 flex items-center justify-between px-4 py-3 border-b border-white/50">
              <div className="flex items-center gap-2 min-w-0">
                <Moon className="w-4 h-4 text-indigo-600 shrink-0" />
                <div className="min-w-0">
                  <h2 className="text-sm font-bold text-slate-900">Hẹn giờ ngủ</h2>
                  <p className="text-[11px] text-slate-500 truncate">
                    {sleepTimer
                      ? sleepTimer.mode === 'tracks'
                        ? `Đang bật: dừng sau ${sleepTimer.remainingTracks} bài hát`
                        : `Đang bật: dừng lúc ${sleepTimer.label}${sleepTimer.isTomorrow ? ' (ngày mai)' : ''}`
                      : 'Tự động tạm dừng phát nhạc'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSleepModalOpen(false)}
                aria-label="Đóng"
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-white/60 transition-colors shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="shrink-0 px-4 pt-3">
              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl tnhac-glass-3d-sub">
                <button
                  type="button"
                  onClick={() => {
                    playUiSound('tap');
                    setSleepModalTab('tracks');
                  }}
                  className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-2 text-xs font-semibold rounded-lg transition-colors ${
                    sleepModalTab === 'tracks'
                      ? 'bg-white text-sky-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <ListMusic className="w-3.5 h-3.5 shrink-0" />
                  <span>Theo số bài</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    playUiSound('tap');
                    setSleepModalTab('clock');
                  }}
                  className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-2 text-xs font-semibold rounded-lg transition-colors ${
                    sleepModalTab === 'clock'
                      ? 'bg-white text-sky-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Clock3 className="w-3.5 h-3.5 shrink-0" />
                  <span>Đến giờ</span>
                </button>
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto px-4 py-3.5 space-y-3">
              {sleepModalTab === 'tracks' ? (
                <>
                  <div className="grid grid-cols-5 gap-1.5">
                    {[1, 2, 3, 5, 10].map((count) => {
                      const active = sleepTrackDraft === count;
                      return (
                        <button
                          key={count}
                          type="button"
                          onClick={() => {
                            playUiSound('select');
                            handleStartTrackSleepTimer(count);
                          }}
                          className={`tnhac-btn-press py-2 px-1 rounded-xl text-xs font-semibold border transition-colors ${
                            active
                              ? 'border-sky-500 bg-sky-50 text-sky-700'
                              : 'border-slate-200/80 bg-white/75 text-slate-700 hover:border-sky-300'
                          }`}
                        >
                          {count === 1 ? '1 bài' : `${count} bài`}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex items-center justify-between gap-2 rounded-xl tnhac-glass-3d-sub px-3 py-2">
                    <span className="text-xs font-medium text-slate-700">Tùy chỉnh số bài</span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setSleepTrackDraft((v) => Math.max(1, v - 1))}
                        aria-label="Giảm số bài"
                        className="w-7 h-7 rounded-lg bg-white border border-slate-200 text-slate-700 font-bold hover:bg-slate-50"
                      >
                        -
                      </button>
                      <span className="w-10 text-center font-mono text-sm font-bold text-slate-900 tabular-nums">
                        {sleepTrackDraft}
                      </span>
                      <button
                        type="button"
                        onClick={() => setSleepTrackDraft((v) => Math.min(99, v + 1))}
                        aria-label="Tăng số bài"
                        className="w-7 h-7 rounded-lg bg-white border border-slate-200 text-slate-700 font-bold hover:bg-slate-50"
                      >
                        +
                      </button>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      playUiSound('select');
                      handleStartTrackSleepTimer(sleepTrackDraft);
                    }}
                    className="tnhac-btn-press w-full py-2.5 rounded-xl bg-sky-600 text-white text-xs font-semibold hover:bg-sky-700 transition-colors"
                  >
                    Dừng sau {sleepTrackDraft} bài hát
                  </button>
                </>
              ) : (
                <>
                  <div className="grid grid-cols-4 gap-1.5">
                    {[15, 30, 45, 60].map((mins) => (
                      <button
                        key={mins}
                        type="button"
                        onClick={() => {
                          playUiSound('select');
                          handleStartMinutesSleepTimer(mins);
                        }}
                        className="tnhac-btn-press py-2 px-1 rounded-xl text-xs font-semibold border border-slate-200/80 bg-white/75 text-slate-700 hover:border-sky-300 hover:text-sky-700 transition-colors"
                      >
                        +{mins} phút
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center justify-between gap-3 rounded-xl tnhac-glass-3d-sub px-3 py-2.5">
                    <label htmlFor="sleep-target-time" className="text-xs font-medium text-slate-700">
                      Chọn giờ dừng
                    </label>
                    <input
                      id="sleep-target-time"
                      type="time"
                      value={sleepTimeDraft}
                      onChange={(e) => setSleepTimeDraft(e.target.value)}
                      className="px-2.5 py-1.5 text-sm font-mono font-semibold rounded-lg border border-slate-200 bg-white text-slate-900 focus:outline-none focus:border-sky-600"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      playUiSound('select');
                      handleStartClockSleepTimer(sleepTimeDraft);
                    }}
                    className="tnhac-btn-press w-full py-2.5 rounded-xl bg-sky-600 text-white text-xs font-semibold hover:bg-sky-700 transition-colors"
                  >
                    Hẹn dừng lúc {sleepTimeDraft || '--:--'}
                  </button>
                </>
              )}

              {sleepTimer && (
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/70">
                  <span className="text-[11px] font-medium text-indigo-700 font-mono tabular-nums">
                    {sleepTimer.mode === 'tracks'
                      ? `Còn lại: ${sleepTimer.remainingTracks} bài`
                      : `Còn lại: ${formatSleepCountdownMs(sleepTimer.targetTimestampMs - sleepClockNow)}`}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      playUiSound('tap');
                      handleCancelSleepTimer();
                    }}
                    className="px-3 py-1.5 rounded-lg text-xs font-semibold text-rose-600 bg-rose-50 hover:bg-rose-100 transition-colors"
                  >
                    Tắt hẹn giờ
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Web Fallback Closed Overlay */}
      {appExitedBanner && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm">
          <div className="w-full max-w-xs rounded-2xl tnhac-glass-3d-modal p-5 text-center space-y-3">
            <div className="w-10 h-10 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
              <Power className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <h3 className="text-sm font-bold text-slate-900">Đã đóng trình phát nhạc</h3>
              <p className="text-xs text-slate-500">
                Âm thanh và hẹn giờ đã dừng hoàn toàn. Bạn có thể đóng thẻ trình duyệt này.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setAppExitedBanner(false)}
              className="w-full py-2 rounded-xl bg-sky-600 text-white text-xs font-semibold hover:bg-sky-700 transition-colors"
            >
              Mở lại trình phát
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
