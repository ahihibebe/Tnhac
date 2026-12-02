import {
  AudioLines,
  Cast,
  CheckCircle2,
  FolderOpen,
  FolderSearch,
  HardDrive,
  Heart,
  ListMusic,
  Loader2,
  Minus,
  Music2,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Repeat,
  Repeat1,
  Search,
  Settings,
  Shuffle,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type CSSProperties,
} from 'react';
import { AdminPanel } from './components/AdminPanel';
import { AppearanceDrawer } from './components/AppearanceDrawer';
import { CastModal } from './components/CastModal';
import { LyricsPanel } from './components/LyricsPanel';
import { TTPodVisualizer } from './components/TTPodVisualizer';
import { useDlnaCast } from './hooks/useDlnaCast';
import {
  useMultiDeviceSync,
  type SyncRoomState,
  type SyncTrackMeta,
} from './hooks/useMultiDeviceSync';
import { useWifiP2pAudio } from './hooks/useWifiP2pAudio';
import type {
  AppearanceSettings,
  B2ConfigStatus,
  EqPresetId,
  FormatFilter,
  RepeatMode,
  Track,
  VisualizerMode,
} from './types/music';
import { getServerBaseUrl, isCapacitorNative, readJsonResponse, resolveApiUrl } from './utils/api';
import {
  directB2SyncCatalog,
  ensureDirectB2Session,
  getDirectB2Status,
  getDirectB2StreamRequestInfo,
  hasValidDirectB2Session,
  isDirectB2Configured,
  loadCachedDirectB2Tracks,
  resolveDirectB2TrackCoverUrl,
  resolveDirectB2TrackStreamUrl,
} from './utils/directB2';
import { formatFileSize, formatGb, formatMbAndGb, formatTime } from './utils/format';
import {
  buildNativeB2ProxyUrl,
  clearOfflineCacheDB,
  ensureNativeAudioProxyInfo,
  filesToOfflineTracks,
  getCachedNativeProxyInfo,
  getOfflineTrackKey,
  rebindNativeProxyTracks,
  rebindNativeProxyUrl,
  rehydrateOfflineTracksFromCache,
  scanAllOfflineMusicNative,
  scanDirectoryWithPicker,
  scanFolderNative,
  scanSavedDirectoryHandle,
  toLanProxyUrl,
} from './utils/offlineScanner';

type AppTab = 'player' | 'library' | 'offline' | 'admin';
type QueueFilter = 'all' | 'online' | 'offline' | 'favorites';

const DEFAULT_APPEARANCE: AppearanceSettings = {
  wallpaperUrl: '',
  whiteVeilOpacity: 85,
  surfaceOpacity: 92,
  blurAmount: 10,
};

const APPEARANCE_STORAGE_KEY = 'ttpod_white_appearance_v1';
const FAVORITES_STORAGE_KEY = 'ttpod_white_favorites_v1';
const OFFLINE_TRACKS_STORAGE_KEY = 'tnhac_offline_tracks_v1';
const DEFAULT_COVER = '/src/assets/images/cover_default_vinyl_1796010501924.jpg';

const EQ_PRESETS: Record<EqPresetId, { label: string; gains: number[] }> = {
  flat: { label: 'Mặc định', gains: [0, 0, 0, 0, 0] },
  bass: { label: 'Bass ấm', gains: [5, 3, 0, -1, 1] },
  crystal: { label: 'Trong trẻo', gains: [1, 0, 2, 4, 5] },
  acoustic: { label: 'Acoustic', gains: [3, 1, 2, 3, 2] },
  vocal: { label: 'Giọng hát', gains: [-2, 1, 4, 3, 0] },
};

const EQ_FREQUENCIES = [60, 230, 910, 3600, 14000];

const FORMAT_FILTER_OPTIONS: Array<{ id: FormatFilter; label: string }> = [
  { id: 'all', label: 'Tất' },
  { id: 'mp3', label: 'MP3' },
  { id: 'flac', label: 'FLAC' },
  { id: 'wav', label: 'WAV' },
  { id: 'm4a', label: 'M4A / AAC' },
  { id: 'ogg', label: 'OGG' },
  { id: '320', label: '320' },
  { id: '128', label: '128' },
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
      blurAmount: typeof parsed.blurAmount === 'number' ? parsed.blurAmount : 10,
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

function loadSavedOfflineTracks(): Track[] {
  try {
    const raw = localStorage.getItem(OFFLINE_TRACKS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is Track =>
          Boolean(
            item &&
              typeof item === 'object' &&
              typeof item.id === 'string' &&
              typeof item.fileName === 'string' &&
              item.source === 'offline'
          )
      )
      .map((item) => ({
        ...item,
        localObjectUrl: item.localObjectUrl?.startsWith('blob:')
          ? undefined
          : item.localObjectUrl,
        coverUrl: item.coverUrl?.startsWith('blob:') ? undefined : item.coverUrl,
      }));
  } catch {
    return [];
  }
}

function saveOfflineTracksToStorage(list: Track[]): void {
  try {
    if (list.length === 0) {
      localStorage.removeItem(OFFLINE_TRACKS_STORAGE_KEY);
      return;
    }
    const serializable = list.map((t) => ({
      ...t,
      localObjectUrl: t.localObjectUrl?.startsWith('blob:') ? undefined : t.localObjectUrl,
      coverUrl: t.coverUrl?.startsWith('blob:') ? undefined : t.coverUrl,
    }));
    localStorage.setItem(OFFLINE_TRACKS_STORAGE_KEY, JSON.stringify(serializable));
  } catch {
    // Ignore storage quota issues
  }
}

function resolveCoverUrl(track: Track | null): string {
  if (!track) return DEFAULT_COVER;
  if (track.source === 'offline') {
    if (track.coverUrl?.startsWith('/api/')) {
      return resolveApiUrl(track.coverUrl);
    }
    if (track.coverUrl && isCapacitorNative()) {
      return rebindNativeProxyUrl(track.coverUrl, getCachedNativeProxyInfo()) || track.coverUrl;
    }
    return track.coverUrl || DEFAULT_COVER;
  }
  if (!getServerBaseUrl() && isDirectB2Configured() && track.source === 'b2') {
    return resolveDirectB2TrackCoverUrl(track) || DEFAULT_COVER;
  }
  if (track.coverUrl) return resolveApiUrl(track.coverUrl);
  return resolveApiUrl(`/api/tracks/${encodeURIComponent(track.id)}/cover`);
}

function matchesFormatFilter(track: Track, filter: FormatFilter): boolean {
  if (filter === 'all') return true;
  const fmt = track.format.toLowerCase();
  if (filter === 'mp3') return fmt === 'mp3';
  if (filter === 'flac') return fmt === 'flac';
  if (filter === 'wav') return fmt === 'wav';
  if (filter === 'm4a') return fmt === 'm4a' || fmt === 'aac' || fmt === 'mp4';
  if (filter === 'ogg') return fmt === 'ogg' || fmt === 'opus';
  if (filter === '320') {
    if (fmt === 'flac' || fmt === 'wav') return true;
    if (track.bitrateKbps && track.bitrateKbps >= 300) return true;
    if (/320/.test(track.fileName) || /320/.test(track.title)) return true;
    if (track.duration > 0 && track.fileSize > 0) {
      const estKbps = (track.fileSize * 8) / (track.duration * 1000);
      return estKbps >= 290;
    }
    return false;
  }
  if (filter === '128') {
    if (fmt === 'flac' || fmt === 'wav') return false;
    if (track.bitrateKbps && track.bitrateKbps > 0) return track.bitrateKbps <= 192;
    if (/\b128\b|128k/i.test(track.fileName) || /\b128\b|128k/i.test(track.title)) return true;
    if (track.duration > 0 && track.fileSize > 0) {
      const estKbps = (track.fileSize * 8) / (track.duration * 1000);
      return estKbps > 0 && estKbps <= 192;
    }
    return false;
  }
  return true;
}

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('player');
  const [tracks, setTracks] = useState<Track[]>([]);
  const [offlineTracks, setOfflineTracks] = useState<Track[]>(loadSavedOfflineTracks);
  const [b2Status, setB2Status] = useState<B2ConfigStatus>({
    configured: false,
    keyIdMasked: '',
    bucketName: '',
    bucketId: '',
    source: 'none',
  });
  const [loadingTracks, setLoadingTracks] = useState(true);
  const [refreshingOnline, setRefreshingOnline] = useState(false);
  const [tracksError, setTracksError] = useState('');

  // Offline scanner state
  const [scanningOffline, setScanningOffline] = useState(false);
  const [offlineMessage, setOfflineMessage] = useState('');
  const [offlineScanLive, setOfflineScanLive] = useState<{
    addedCount: number;
    latestTitle: string;
    recentTitles: string[];
  } | null>(null);
  const [recentOfflineIds, setRecentOfflineIds] = useState<string[]>([]);
  const folderInputRef = useRef<HTMLInputElement | null>(null);

  // Playback state
  const [currentTrackId, setCurrentTrackId] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.85);
  const [muted, setMuted] = useState(false);
  const [volumePopoverOpen, setVolumePopoverOpen] = useState(false);
  const volumePopoverRef = useRef<HTMLDivElement | null>(null);
  const [shuffle, setShuffle] = useState(false);
  const [repeatMode, setRepeatMode] = useState<RepeatMode>('all');
  const [audioError, setAudioError] = useState('');

  // Visualizer & EQ state
  const [visualizerMode, setVisualizerMode] = useState<VisualizerMode>('bars');
  const [eqPreset, setEqPreset] = useState<EqPresetId>('flat');
  const [showLyrics, setShowLyrics] = useState(true);

  // Search, Filters & Favorites
  const [searchQuery, setSearchQuery] = useState('');
  const [queueFilter, setQueueFilter] = useState<QueueFilter>('all');
  const [offlineFolderFilter, setOfflineFolderFilter] = useState<string>('all');
  const [formatFilter, setFormatFilter] = useState<FormatFilter>('all');
  const [favorites, setFavorites] = useState<string[]>(loadSavedFavorites);

  // Settings (Wallpaper + Admin entry) & Chromecast Modal
  const [appearance, setAppearance] = useState<AppearanceSettings>(loadSavedAppearance);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [castModalOpen, setCastModalOpen] = useState(false);

  // Admin auth token held strictly in React memory (never localStorage)
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [adminUsername, setAdminUsername] = useState<string | null>(null);

  // Audio + Web Audio API refs (audioRef = CORS/WebAudio EQ, plainAudioRef = direct remote streams without CORS)
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const plainAudioRef = useRef<HTMLAudioElement | null>(null);
  const usePlainAudioRef = useRef(false);
  const retriedTrackIdsRef = useRef<Set<string>>(new Set());
  const playbackAttemptRef = useRef(0);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const eqNodesRef = useRef<BiquadFilterNode[]>([]);
  const sourceNodeRef = useRef<MediaElementAudioSourceNode | null>(null);
  const [analyserState, setAnalyserState] = useState<AnalyserNode | null>(null);

  const getActiveAudioEl = useCallback(
    () => (usePlainAudioRef.current ? plainAudioRef.current : audioRef.current),
    []
  );

  // DLNA/UPnP Cast & Multi-Device WebSocket Sync integrations
  const dlnaCast = useDlnaCast();
  const multiSync = useMultiDeviceSync();
  const [remoteSyncTrack, setRemoteSyncTrack] = useState<Track | null>(null);
  const [syncStatusNotice, setSyncStatusNotice] = useState('');
  const isApplyingRemoteSyncRef = useRef(false);
  const lastAppliedSyncKeyRef = useRef('');
  const pendingSeekSecRef = useRef<number | null>(null);
  const latestSyncRoomStateRef = useRef<SyncRoomState | null>(null);
  const latestEventKeyRef = useRef('');
  const multiSyncJoinedRef = useRef(false);
  multiSyncJoinedRef.current = multiSync.joined;
  latestSyncRoomStateRef.current = multiSync.roomState;

  // Combined catalog (Online/Server + Scanned Offline)
  const allTracks = useMemo(() => [...tracks, ...offlineTracks], [tracks, offlineTracks]);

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

  const offlineTracksRef = useRef<Track[]>(offlineTracks);
  useEffect(() => {
    offlineTracksRef.current = offlineTracks;
    saveOfflineTracksToStorage(offlineTracks);
  }, [offlineTracks]);

  const getLocalOfflineTrack = useCallback(
    (trackId: string) => offlineTracksRef.current.find((t) => t.id === trackId),
    []
  );
  const wifiP2p = useWifiP2pAudio({
    joined: multiSync.joined,
    clientId: multiSync.clientId,
    getLocalOfflineTrack,
    sendSignal: multiSync.sendSignal,
    subscribeSignals: multiSync.subscribeSignals,
  });
  const remoteSyncHostMapRef = useRef<
    Map<string, { hostClientId: string; format?: string; fileName?: string }>
  >(new Map());
  const {
    transferStatus: wifiP2pTransferStatus,
    p2pError: wifiP2pError,
    requestTrackP2p,
    getCachedReceivedUrl,
    evictCachedTrack,
    clearCache: clearWifiP2pCache,
  } = wifiP2p;

  // Revoke offline blob URLs only on unmount
  useEffect(() => {
    return () => {
      offlineTracksRef.current.forEach((t) => {
        if (t.localObjectUrl?.startsWith('blob:')) URL.revokeObjectURL(t.localObjectUrl);
        if (t.coverUrl?.startsWith('blob:')) URL.revokeObjectURL(t.coverUrl);
      });
    };
  }, []);

  const applyServerTracks = useCallback((nextTracks: Track[], nextB2?: B2ConfigStatus) => {
    setTracks(nextTracks);
    if (nextB2) setB2Status(nextB2);

    setCurrentTrackId((prevId) => {
      const offlineList = offlineTracksRef.current;
      if (!prevId) {
        return nextTracks[0]?.id ?? offlineList[0]?.id ?? null;
      }
      const stillInOnline = nextTracks.some((t) => t.id === prevId);
      const stillInOffline = offlineList.some((t) => t.id === prevId);
      if (stillInOnline || stillInOffline) {
        return prevId;
      }
      [audioRef.current, plainAudioRef.current].forEach((el) => {
        if (!el) return;
        el.pause();
        el.removeAttribute('src');
        el.load();
      });
      setIsPlaying(false);
      setCurrentTime(0);
      setDuration(0);
      return nextTracks[0]?.id ?? offlineList[0]?.id ?? null;
    });
  }, []);

  // Fetch track catalog (optionally syncing Backblaze B2)
  const fetchTracks = useCallback(
    async (options?: { sync?: boolean; silent?: boolean }) => {
      const sync = options?.sync ?? false;
      const silent = options?.silent ?? false;

      if (!getServerBaseUrl() && isDirectB2Configured()) {
        if (!silent) setLoadingTracks(true);
        if (sync) setRefreshingOnline(true);
        setTracksError('');
        try {
          const cached = loadCachedDirectB2Tracks();
          if (cached.length > 0) {
            applyServerTracks(cached, getDirectB2Status());
          }
          if (sync || cached.length === 0) {
            const result = await directB2SyncCatalog();
            applyServerTracks(result.tracks, result.b2Status);
          } else if (!hasValidDirectB2Session()) {
            await ensureDirectB2Session();
          }
        } catch (err) {
          if (!silent) {
            setTracksError(
              err instanceof Error ? err.message : 'Không thể đồng bộ trực tiếp Backblaze B2.'
            );
          }
        } finally {
          if (!silent) setLoadingTracks(false);
          if (sync) setRefreshingOnline(false);
        }
        return;
      }

      if (isCapacitorNative() && !getServerBaseUrl()) {
        if (!silent) {
          setLoadingTracks(false);
          setTracksError(
            'Ứng dụng APK chưa cấu hình máy chủ hoặc Backblaze B2. Vào Quản trị để kết nối trực tiếp Backblaze B2 hoặc nghe nhạc offline.'
          );
        }
        return;
      }

      if (!silent) setLoadingTracks(true);
      if (sync) setRefreshingOnline(true);
      setTracksError('');
      try {
        const res = await fetch(resolveApiUrl(`/api/tracks${sync ? '?sync=1' : ''}`), {
          cache: 'no-store',
        });
        const data = await readJsonResponse<{
          tracks?: Track[];
          b2Status?: B2ConfigStatus;
          error?: string;
        }>(res);
        if (!res.ok) {
          if (!silent) setTracksError(data.error || 'Không thể tải danh sách nhạc.');
          return;
        }
        const list = Array.isArray(data.tracks) ? data.tracks : [];
        applyServerTracks(list, data.b2Status);
      } catch (err) {
        if (!silent) {
          setTracksError(
            err instanceof Error && err.message && !/failed to fetch|networkerror/i.test(err.message)
              ? err.message
              : 'Không thể kết nối máy chủ nhạc.'
          );
        }
      } finally {
        if (!silent) setLoadingTracks(false);
        if (sync) setRefreshingOnline(false);
      }
    },
    [applyServerTracks]
  );

  useEffect(() => {
    if (isCapacitorNative()) {
      ensureNativeAudioProxyInfo()
        .then((info) => {
          if (info) {
            setOfflineTracks((prev) => rebindNativeProxyTracks(prev, info));
          }
        })
        .catch(() => null);
    } else if (offlineTracksRef.current.length > 0) {
      rehydrateOfflineTracksFromCache(offlineTracksRef.current)
        .then((restored) => {
          setOfflineTracks((prev) => {
            if (prev.length === 0) return prev;
            const restoredMap = new Map(restored.map((t) => [t.id, t]));
            let changed = false;
            const next = prev.map((t) => {
              const hit = restoredMap.get(t.id);
              if (hit && hit.localObjectUrl && hit.localObjectUrl !== t.localObjectUrl) {
                changed = true;
                return { ...t, localObjectUrl: hit.localObjectUrl };
              }
              return t;
            });
            return changed ? next : prev;
          });
        })
        .catch(() => {});
    }
    fetchTracks({ sync: true });
  }, [fetchTracks]);

  useEffect(() => {
    if (activeTab === 'player' || activeTab === 'library') {
      fetchTracks({ sync: false, silent: true });
    }
  }, [activeTab, fetchTracks]);

  const currentTrack = useMemo(
    () =>
      allTracks.find((t) => t.id === currentTrackId) ||
      (remoteSyncTrack && remoteSyncTrack.id === currentTrackId ? remoteSyncTrack : null) ||
      allTracks[0] ||
      null,
    [allTracks, currentTrackId, remoteSyncTrack]
  );

  // Queue filter (Player sidebar)
  const filteredQueueTracks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allTracks.filter((t) => {
      if (queueFilter === 'online' && t.source === 'offline') return false;
      if (queueFilter === 'offline' && t.source !== 'offline') return false;
      if (queueFilter === 'favorites' && !favorites.includes(t.id)) return false;
      if (!matchesFormatFilter(t, formatFilter)) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q) ||
        t.album.toLowerCase().includes(q)
      );
    });
  }, [allTracks, searchQuery, queueFilter, formatFilter, favorites]);

  // Online Library filter (Nhạc Online tab - only online tracks)
  const filteredOnlineTracks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tracks.filter((t) => {
      if (!matchesFormatFilter(t, formatFilter)) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q) ||
        t.album.toLowerCase().includes(q)
      );
    });
  }, [tracks, searchQuery, formatFilter]);

  const onlineStorageStats = useMemo(() => {
    const fallbackTotal = 10 * 1024 * 1024 * 1024;
    const tracksUsedBytes = tracks.reduce((sum, t) => sum + (Number(t.fileSize) || 0), 0);
    const serverStorage = b2Status.storage;
    const totalBytes =
      serverStorage && serverStorage.totalBytes > 0 ? serverStorage.totalBytes : fallbackTotal;
    const usedBytes =
      serverStorage && serverStorage.usedBytes >= tracksUsedBytes
        ? serverStorage.usedBytes
        : tracksUsedBytes;
    const remainingBytes = Math.max(0, totalBytes - usedBytes);
    const usedPercent =
      totalBytes > 0 ? Math.min(100, Math.max(0, (usedBytes / totalBytes) * 100)) : 0;
    return {
      totalBytes,
      usedBytes,
      remainingBytes,
      usedPercent,
    };
  }, [b2Status.storage, tracks]);

  const offlineFolders = useMemo(() => {
    const counts = new Map<string, number>();
    for (const t of offlineTracks) {
      const folder = t.album || 'Bộ nhớ thiết bị';
      counts.set(folder, (counts.get(folder) || 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count);
  }, [offlineTracks]);

  const filteredOfflineTracks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return offlineTracks.filter((t) => {
      if (offlineFolderFilter !== 'all' && (t.album || 'Bộ nhớ thiết bị') !== offlineFolderFilter) {
        return false;
      }
      if (!matchesFormatFilter(t, formatFilter)) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q) ||
        t.album.toLowerCase().includes(q)
      );
    });
  }, [offlineTracks, offlineFolderFilter, searchQuery, formatFilter]);

  const ensureAudioGraph = useCallback(() => {
    const audioEl = audioRef.current;
    if (!audioEl) return;

    if (!audioCtxRef.current) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      const source = ctx.createMediaElementSource(audioEl);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.78;

      const filters = EQ_FREQUENCIES.map((freq, idx) => {
        const filter = ctx.createBiquadFilter();
        filter.type =
          idx === 0 ? 'lowshelf' : idx === EQ_FREQUENCIES.length - 1 ? 'highshelf' : 'peaking';
        filter.frequency.value = freq;
        filter.Q.value = 1.1;
        filter.gain.value = EQ_PRESETS[eqPreset].gains[idx] || 0;
        return filter;
      });

      let prevNode: AudioNode = source;
      for (const f of filters) {
        prevNode.connect(f);
        prevNode = f;
      }
      prevNode.connect(analyser);
      analyser.connect(ctx.destination);

      ctx.onstatechange = () => {
        if (ctx.state === 'suspended' && audioRef.current && !audioRef.current.paused) {
          ctx.resume().catch(() => {});
        }
      };

      audioCtxRef.current = ctx;
      sourceNodeRef.current = source;
      eqNodesRef.current = filters;
      analyserRef.current = analyser;
      setAnalyserState(analyser);
    }

    if (audioCtxRef.current.state === 'suspended') {
      audioCtxRef.current.resume().catch(() => {});
    }
  }, [eqPreset]);

  // Keep background audio graph alive across tab/screen-lock transitions
  useEffect(() => {
    const handleVisibilityChange = () => {
      const activeEl = getActiveAudioEl();
      if (
        !usePlainAudioRef.current &&
        activeEl &&
        !activeEl.paused &&
        audioCtxRef.current?.state === 'suspended'
      ) {
        audioCtxRef.current.resume().catch(() => {});
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [getActiveAudioEl]);

  useEffect(() => {
    const gains = EQ_PRESETS[eqPreset].gains;
    eqNodesRef.current.forEach((node, idx) => {
      node.gain.value = gains[idx] ?? 0;
    });
  }, [eqPreset]);

  useEffect(() => {
    [audioRef.current, plainAudioRef.current].forEach((el) => {
      if (!el) return;
      el.volume = volume;
      el.muted = muted;
    });
  }, [volume, muted]);

  useEffect(() => {
    if (!volumePopoverOpen) return;
    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      if (volumePopoverRef.current && !volumePopoverRef.current.contains(e.target as Node)) {
        setVolumePopoverOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setVolumePopoverOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [volumePopoverOpen]);

  const applyVolumeLevel = useCallback(
    (nextLevel: number) => {
      const clamped = Math.max(0, Math.min(1, Math.round(nextLevel * 100) / 100));
      setVolume(clamped);
      setMuted(clamped === 0);
      if (dlnaCast.castConnected) {
        dlnaCast.setCastVolumeLevel(clamped);
      }
    },
    [dlnaCast]
  );

  const stepVolume = useCallback(
    (delta: number) => {
      const base = muted ? 0 : volume;
      applyVolumeLevel(base + delta);
    },
    [applyVolumeLevel, muted, volume]
  );

  const isDirectB2Active = () => !getServerBaseUrl() && isDirectB2Configured();

  const shouldUsePlainAudio = useCallback((track: Track, streamUrl: string): boolean => {
    if (!streamUrl) return false;
    if (streamUrl.startsWith('http://127.0.0.1:')) return false;
    if (track.source === 'offline') return false;
    if (isDirectB2Active() && track.source === 'b2') return true;
    if (streamUrl.startsWith('http://') || streamUrl.startsWith('https://')) {
      if (streamUrl.startsWith(window.location.origin)) return false;
      const serverBase = getServerBaseUrl();
      if (serverBase && streamUrl.startsWith(serverBase)) return false;
      return true;
    }
    return false;
  }, []);

  const getTrackAudioUrl = useCallback((track: Track): string => {
    if (track.remoteStreamUrl) {
      return track.remoteStreamUrl.startsWith('/')
        ? resolveApiUrl(track.remoteStreamUrl)
        : track.remoteStreamUrl;
    }
    if (track.source === 'offline') {
      if (track.localObjectUrl) {
        if (isCapacitorNative()) {
          return (
            rebindNativeProxyUrl(track.localObjectUrl, getCachedNativeProxyInfo()) ||
            track.localObjectUrl
          );
        }
        return track.localObjectUrl;
      }
      return track.fallbackObjectUrl || '';
    }
    if (isDirectB2Active() && track.source === 'b2') {
      if (isCapacitorNative()) {
        const reqInfo = getDirectB2StreamRequestInfo(track);
        if (reqInfo) {
          const proxied = buildNativeB2ProxyUrl(reqInfo);
          if (proxied) return proxied;
        }
      }
      return resolveDirectB2TrackStreamUrl(track);
    }
    return resolveApiUrl(`/api/tracks/${encodeURIComponent(track.id)}/stream`);
  }, []);

  const getCastAudioUrl = useCallback(
    (track: Track): string => {
      if (track.remoteStreamUrl) {
        return track.remoteStreamUrl.startsWith('/')
          ? resolveApiUrl(track.remoteStreamUrl)
          : track.remoteStreamUrl;
      }
      if (isDirectB2Active() && track.source === 'b2') {
        if (isCapacitorNative()) {
          const reqInfo = getDirectB2StreamRequestInfo(track);
          if (reqInfo) {
            const lanUrl = buildNativeB2ProxyUrl({ ...reqInfo, preferLan: true });
            if (lanUrl) return lanUrl;
          }
        }
        return resolveDirectB2TrackStreamUrl(track);
      }
      if (track.source === 'offline') {
        return getTrackAudioUrl(track);
      }
      if (!getServerBaseUrl()) {
        return `/api/tracks/${encodeURIComponent(track.id)}/stream`;
      }
      return getTrackAudioUrl(track);
    },
    [getTrackAudioUrl]
  );

  const toSyncTrackMeta = useCallback(
    (track: Track): SyncTrackMeta => {
      const coverUrl = track.source === 'offline' ? undefined : resolveCoverUrl(track);
      const isLocalOffline = track.source === 'offline' && !track.remoteStreamUrl;
      const nativeInfo = isCapacitorNative() ? getCachedNativeProxyInfo() : null;
      const lanStreamUrl =
        isLocalOffline && nativeInfo ? toLanProxyUrl(track.localObjectUrl, nativeInfo) : undefined;
      const lanCoverUrl =
        isLocalOffline && nativeInfo && track.coverUrl?.startsWith('http://127.0.0.1:')
          ? toLanProxyUrl(track.coverUrl, nativeInfo)
          : undefined;
      const preservedHostId =
        track.source === 'offline'
          ? isLocalOffline
            ? multiSync.clientId
            : multiSync.roomState?.trackMeta?.hostClientId
          : undefined;

      return {
        id: track.id,
        title: track.title,
        artist: track.artist,
        album: track.album,
        format: track.format,
        fileName: track.fileName,
        fileSize: track.fileSize,
        duration: track.duration,
        source: track.source,
        coverUrl,
        hostClientId: preservedHostId,
        lanStreamUrl:
          lanStreamUrl && !lanStreamUrl.startsWith('http://127.0.0.1:')
            ? lanStreamUrl
            : undefined,
        lanCoverUrl:
          lanCoverUrl && !lanCoverUrl.startsWith('http://127.0.0.1:') ? lanCoverUrl : undefined,
      };
    },
    [multiSync.clientId, multiSync.roomState?.trackMeta?.hostClientId]
  );

  const handledFailureAttemptRef = useRef<number>(-1);

  const diagnoseAndHandleAudioFailure = useCallback(
    async (params: {
      track: Track | undefined;
      streamUrl: string;
      usePlain: boolean;
      mediaCode?: number;
      errName?: string;
      startAtSec?: number;
      attemptId: number;
      retryFn: (track: Track, url: string, forcePlain: boolean, startAtSec?: number) => void;
    }) => {
      const { track, streamUrl, usePlain, mediaCode, errName, startAtSec, attemptId, retryFn } =
        params;

      if (errName === 'AbortError') return;

      if (errName === 'NotAllowedError') {
        setIsPlaying(false);
        setAudioError('Thiết bị tạm chặn phát tự động — hãy bấm nút Phát để bắt đầu.');
        return;
      }

      if (handledFailureAttemptRef.current === attemptId) {
        return;
      }
      handledFailureAttemptRef.current = attemptId;

      if (
        track &&
        track.source === 'offline' &&
        track.fallbackObjectUrl &&
        streamUrl !== track.fallbackObjectUrl &&
        !retriedTrackIdsRef.current.has(`${track.id}:fb`)
      ) {
        retriedTrackIdsRef.current.add(`${track.id}:fb`);
        retryFn(track, track.fallbackObjectUrl, usePlain, startAtSec);
        return;
      }

      if (
        track &&
        isDirectB2Active() &&
        track.source === 'b2' &&
        !retriedTrackIdsRef.current.has(`${track.id}:b2auth`)
      ) {
        retriedTrackIdsRef.current.add(`${track.id}:b2auth`);
        const nextAttemptId = ++playbackAttemptRef.current;
        try {
          await Promise.all([
            ensureDirectB2Session(true),
            isCapacitorNative() ? ensureNativeAudioProxyInfo() : Promise.resolve(null),
          ]);
          if (playbackAttemptRef.current !== nextAttemptId) return;
          const freshUrl = getTrackAudioUrl(track);
          if (freshUrl) {
            retryFn(track, freshUrl, usePlain, startAtSec);
            return;
          }
        } catch (authErr) {
          if (playbackAttemptRef.current !== nextAttemptId) return;
          setIsPlaying(false);
          setAudioError(
            authErr instanceof Error
              ? authErr.message
              : 'Không thể xác thực lại phiên Backblaze B2.'
          );
          return;
        }
      }

      if (
        track &&
        track.source === 'offline' &&
        track.remoteStreamUrl &&
        multiSyncJoinedRef.current
      ) {
        const hostInfo = remoteSyncHostMapRef.current.get(track.id);
        const isLanHttp = !track.remoteStreamUrl.startsWith('blob:');

        if (isLanHttp && hostInfo?.hostClientId && !retriedTrackIdsRef.current.has(`${track.id}:p2p`)) {
          retriedTrackIdsRef.current.add(`${track.id}:p2p`);
          const nextAttemptId = ++playbackAttemptRef.current;
          setSyncStatusNotice(
            `Đang chuyển sang nhận trực tiếp WebRTC qua Wi-Fi cho bài "${track.title}"...`
          );
          try {
            const p2pResult = await requestTrackP2p({
              hostClientId: hostInfo.hostClientId,
              trackId: track.id,
              format: hostInfo.format || track.format,
              fileName: hostInfo.fileName || track.fileName,
              skipLanHttp: true,
              forceRefresh: true,
            });
            if (playbackAttemptRef.current !== nextAttemptId) return;
            setSyncStatusNotice('');
            if (p2pResult?.url) {
              const updatedTrack: Track = { ...track, remoteStreamUrl: p2pResult.url };
              setRemoteSyncTrack(updatedTrack);
              retryFn(updatedTrack, p2pResult.url, usePlain, startAtSec);
              return;
            }
          } catch {
            if (playbackAttemptRef.current !== nextAttemptId) return;
            setSyncStatusNotice('');
          }
        } else if (
          !isLanHttp &&
          !usePlain &&
          !retriedTrackIdsRef.current.has(`${track.id}:plain`)
        ) {
          retriedTrackIdsRef.current.add(`${track.id}:plain`);
          retryFn(track, streamUrl, true, startAtSec);
          return;
        } else if (
          !isLanHttp &&
          hostInfo?.hostClientId &&
          !retriedTrackIdsRef.current.has(`${track.id}:p2pblob`)
        ) {
          retriedTrackIdsRef.current.add(`${track.id}:p2pblob`);
          evictCachedTrack(track.id);
          const nextAttemptId = ++playbackAttemptRef.current;
          setSyncStatusNotice(`Đang tải lại bài "${track.title}" qua Wi-Fi P2P...`);
          try {
            const p2pResult = await requestTrackP2p({
              hostClientId: hostInfo.hostClientId,
              trackId: track.id,
              format: hostInfo.format || track.format,
              fileName: hostInfo.fileName || track.fileName,
              skipLanHttp: true,
              forceRefresh: true,
            });
            if (playbackAttemptRef.current !== nextAttemptId) return;
            setSyncStatusNotice('');
            if (p2pResult?.url) {
              const updatedTrack: Track = { ...track, remoteStreamUrl: p2pResult.url };
              setRemoteSyncTrack(updatedTrack);
              retryFn(updatedTrack, p2pResult.url, false, startAtSec);
              return;
            }
          } catch {
            if (playbackAttemptRef.current !== nextAttemptId) return;
            setSyncStatusNotice('');
          }
        }
      }

      const isHttpStream =
        streamUrl.startsWith('/api/') ||
        streamUrl.startsWith('http://') ||
        streamUrl.startsWith('https://');

      if (isHttpStream) {
        try {
          const probeRes = await fetch(streamUrl, {
            method: 'GET',
            headers: { Range: 'bytes=0-1' },
          });
          if (playbackAttemptRef.current !== attemptId) return;

          if (!probeRes.ok && probeRes.status !== 206) {
            const rawText = await probeRes.text().catch(() => '');
            let parsedCode = '';
            let parsedError = '';
            let parsedMessage = '';
            if (rawText) {
              try {
                const json = JSON.parse(rawText) as {
                  code?: unknown;
                  error?: unknown;
                  message?: unknown;
                };
                parsedCode = typeof json.code === 'string' ? json.code : '';
                parsedError = typeof json.error === 'string' ? json.error : '';
                parsedMessage = typeof json.message === 'string' ? json.message : '';
              } catch {
                // Non-JSON error body
              }
            }

            setIsPlaying(false);
            if (parsedCode === 'download_cap_exceeded') {
              setAudioError(
                parsedError ||
                  'Backblaze B2 đã hết hạn mức tải xuống hôm nay (gói miễn phí giới hạn 1 GB hoặc 2.500 lượt Class B/ngày). Hãy vào Backblaze.com → Caps & Alerts để tăng hạn mức hoặc thử lại sau.'
              );
              return;
            }
            if (parsedError) {
              setAudioError(parsedError);
              return;
            }
            if (probeRes.status === 401) {
              setAudioError(
                'Phiên Backblaze B2 hết hạn hoặc thiếu quyền đọc tệp. Hãy kiểm tra lại trong Quản trị.'
              );
              return;
            }
            if (probeRes.status === 404) {
              setAudioError(
                'Không tìm thấy tệp âm thanh trên máy chủ hoặc Backblaze B2. Hãy bấm Cập nhật danh sách.'
              );
              return;
            }
            setAudioError(
              parsedMessage
                ? `Máy chủ trả về lỗi HTTP ${probeRes.status}: ${parsedMessage}`
                : `Không thể tải luồng nhạc từ máy chủ (HTTP ${probeRes.status}).`
            );
            return;
          }

          const probeMime = (probeRes.headers.get('content-type') || '').split(';')[0].trim();
          await probeRes.body?.cancel().catch(() => {});

          if (
            track &&
            !usePlain &&
            !retriedTrackIdsRef.current.has(`${track.id}:plain`)
          ) {
            retriedTrackIdsRef.current.add(`${track.id}:plain`);
            retryFn(track, streamUrl, true, startAtSec);
            return;
          }

          setIsPlaying(false);
          setAudioError(
            `Trình duyệt không giải mã được tệp ${track?.format || 'âm thanh'} này${probeMime ? ` (${probeMime})` : ''}${mediaCode ? ` (code=${mediaCode})` : ''}.`
          );
          return;
        } catch {
          if (playbackAttemptRef.current !== attemptId) return;
          if (
            track &&
            !usePlain &&
            (streamUrl.startsWith('http://') || streamUrl.startsWith('https://')) &&
            !streamUrl.startsWith(window.location.origin) &&
            !retriedTrackIdsRef.current.has(`${track.id}:plain`)
          ) {
            retriedTrackIdsRef.current.add(`${track.id}:plain`);
            retryFn(track, streamUrl, true, startAtSec);
            return;
          }
          setIsPlaying(false);
          setAudioError(
            'Không thể kết nối luồng phát nhạc. Hãy kiểm tra lại mạng hoặc địa chỉ máy chủ.'
          );
          return;
        }
      }

      setIsPlaying(false);
      const detail = [errName, mediaCode ? `code=${mediaCode}` : ''].filter(Boolean).join(', ');
      setAudioError(
        `Không thể phát bài hát này${detail ? ` (${detail})` : ''}. Hãy kiểm tra lại tệp âm thanh.`
      );
    },
    [evictCachedTrack, getTrackAudioUrl, requestTrackP2p]
  );

  const startPlaybackWithUrl = useCallback(
    (track: Track, streamUrl: string, forcePlain = false, startAtSec?: number) => {
      const attemptId = ++playbackAttemptRef.current;
      handledFailureAttemptRef.current = -1;

      if (!streamUrl) {
        setIsPlaying(false);
        setAudioError(
          track.source === 'b2'
            ? 'Phiên Backblaze B2 chưa sẵn sàng hoặc đã hết hạn. Hãy thử phát lại.'
            : 'Không tìm thấy đường dẫn phát nhạc hợp lệ.'
        );
        return;
      }

      const usePlain = forcePlain || shouldUsePlainAudio(track, streamUrl);
      usePlainAudioRef.current = usePlain;

      const targetEl = usePlain ? plainAudioRef.current : audioRef.current;
      const inactiveEl = usePlain ? audioRef.current : plainAudioRef.current;

      if (inactiveEl && !inactiveEl.paused) {
        inactiveEl.pause();
      }
      if (inactiveEl?.getAttribute('src')) {
        inactiveEl.removeAttribute('src');
        inactiveEl.load();
      }

      if (!targetEl) return;

      if (!usePlain) {
        ensureAudioGraph();
      }
      targetEl.volume = volume;
      targetEl.muted = muted;

      const srcChanged = targetEl.getAttribute('src') !== streamUrl;
      if (srcChanged) {
        pendingSeekSecRef.current =
          typeof startAtSec === 'number' && startAtSec > 0 ? startAtSec : null;
        targetEl.src = streamUrl;
      } else if (typeof startAtSec === 'number' && startAtSec >= 0) {
        pendingSeekSecRef.current = null;
        targetEl.currentTime = startAtSec;
        setCurrentTime(startAtSec);
      }

      targetEl
        .play()
        .then(() => {
          if (playbackAttemptRef.current !== attemptId) return;
          if (pendingSeekSecRef.current !== null && targetEl.readyState >= 1) {
            targetEl.currentTime = pendingSeekSecRef.current;
            setCurrentTime(pendingSeekSecRef.current);
            pendingSeekSecRef.current = null;
          }
          setIsPlaying(true);
          setAudioError('');
        })
        .catch((err: unknown) => {
          if (playbackAttemptRef.current !== attemptId) return;
          const errName =
            err instanceof DOMException ? err.name : err instanceof Error ? err.name : '';
          void diagnoseAndHandleAudioFailure({
            track,
            streamUrl,
            usePlain,
            mediaCode: targetEl.error?.code,
            errName,
            startAtSec,
            attemptId,
            retryFn: startPlaybackWithUrl,
          });
        });
    },
    [diagnoseAndHandleAudioFailure, ensureAudioGraph, muted, shouldUsePlainAudio, volume]
  );

  const playTrack = useCallback(
    (track: Track, options?: { skipSyncEmit?: boolean; startAtSec?: number }) => {
      setAudioError('');
      setCurrentTrackId(track.id);
      retriedTrackIdsRef.current.delete(track.id);
      retriedTrackIdsRef.current.delete(`${track.id}:fb`);
      retriedTrackIdsRef.current.delete(`${track.id}:plain`);
      retriedTrackIdsRef.current.delete(`${track.id}:b2auth`);
      retriedTrackIdsRef.current.delete(`${track.id}:p2p`);
      retriedTrackIdsRef.current.delete(`${track.id}:p2pblob`);

      if (!options?.skipSyncEmit && multiSync.joined && !isApplyingRemoteSyncRef.current) {
        multiSync.emitCommand({
          action: 'track',
          trackId: track.id,
          trackMeta: toSyncTrackMeta(track),
          positionSec: options?.startAtSec ?? 0,
          isPlaying: true,
        });
      }

      if (dlnaCast.castConnected) {
        [audioRef.current, plainAudioRef.current].forEach((el) => el?.pause());
        const prepareCast = async () => {
          if (isDirectB2Active() && track.source === 'b2' && !hasValidDirectB2Session()) {
            await ensureDirectB2Session();
          }
          const streamUrl = getCastAudioUrl(track);
          const coverUrl = resolveCoverUrl(track);
          const ok = await dlnaCast.loadTrackToCast(track, streamUrl, coverUrl);
          if (!ok) {
            setCastModalOpen(true);
          }
        };
        prepareCast().catch(() => {});
        return;
      }

      if (isDirectB2Active() && track.source === 'b2') {
        const needsSession = !hasValidDirectB2Session();
        const needsProxy = isCapacitorNative();
        if (needsSession || needsProxy) {
          const attemptId = ++playbackAttemptRef.current;
          Promise.all([
            needsSession ? ensureDirectB2Session() : Promise.resolve(null),
            needsProxy ? ensureNativeAudioProxyInfo() : Promise.resolve(null),
          ])
            .then(() => {
              if (playbackAttemptRef.current !== attemptId) return;
              const freshUrl = getTrackAudioUrl(track);
              startPlaybackWithUrl(track, freshUrl, false, options?.startAtSec);
            })
            .catch((err) => {
              if (playbackAttemptRef.current !== attemptId) return;
              setIsPlaying(false);
              setAudioError(
                err instanceof Error ? err.message : 'Không thể xác thực lại phiên Backblaze B2.'
              );
            });
          return;
        }
      }

      const streamUrl = getTrackAudioUrl(track);
      startPlaybackWithUrl(track, streamUrl, false, options?.startAtSec);
    },
    [
      dlnaCast,
      getCastAudioUrl,
      getTrackAudioUrl,
      multiSync,
      startPlaybackWithUrl,
      toSyncTrackMeta,
    ]
  );

  // When a DLNA TV/speaker connects, forward current track to the DLNA renderer
  const prevCastConnectedRef = useRef(false);
  useEffect(() => {
    const justConnected = dlnaCast.castConnected && !prevCastConnectedRef.current;
    prevCastConnectedRef.current = dlnaCast.castConnected;

    if (justConnected) {
      [audioRef.current, plainAudioRef.current].forEach((el) => el?.pause());
      setIsPlaying(false);
    }
  }, [dlnaCast.castConnected]);

  useEffect(() => {
    if (!currentTrack) {
      [audioRef.current, plainAudioRef.current].forEach((el) => {
        if (!el) return;
        el.pause();
        el.removeAttribute('src');
        el.load();
      });
      setIsPlaying(false);
      setCurrentTime(0);
      setDuration(0);
      return;
    }

    const streamUrl = getTrackAudioUrl(currentTrack);
    if (!streamUrl) return;
    const usePlain =
      shouldUsePlainAudio(currentTrack, streamUrl) ||
      retriedTrackIdsRef.current.has(`${currentTrack.id}:plain`);
    usePlainAudioRef.current = usePlain;
    const targetEl = usePlain ? plainAudioRef.current : audioRef.current;
    const inactiveEl = usePlain ? audioRef.current : plainAudioRef.current;

    if (inactiveEl && inactiveEl.getAttribute('src')) {
      inactiveEl.pause();
      inactiveEl.removeAttribute('src');
      inactiveEl.load();
    }

    if (targetEl && targetEl.getAttribute('src') !== streamUrl) {
      targetEl.src = streamUrl;
      setCurrentTime(0);
      setDuration(currentTrack.duration || 0);
    }
  }, [currentTrack, getTrackAudioUrl, shouldUsePlainAudio]);

  const togglePlayPause = useCallback(() => {
    if (dlnaCast.castConnected) {
      dlnaCast.toggleCastPlayPause();
      return;
    }

    if (!currentTrack) return;
    setAudioError('');

    if (isDirectB2Active() && currentTrack.source === 'b2') {
      const needsSession = !hasValidDirectB2Session();
      const needsProxy = isCapacitorNative();
      if (needsSession || needsProxy) {
        const attemptId = ++playbackAttemptRef.current;
        Promise.all([
          needsSession ? ensureDirectB2Session() : Promise.resolve(null),
          needsProxy ? ensureNativeAudioProxyInfo() : Promise.resolve(null),
        ])
          .then(() => {
            if (playbackAttemptRef.current !== attemptId) return;
            const freshUrl = getTrackAudioUrl(currentTrack);
            const nextUsePlain = shouldUsePlainAudio(currentTrack, freshUrl);
            const activeEl = nextUsePlain ? plainAudioRef.current : audioRef.current;
            if (!activeEl || activeEl.paused) {
              if (multiSync.joined && !isApplyingRemoteSyncRef.current) {
                multiSync.emitCommand({
                  action: 'play',
                  trackId: currentTrack.id,
                  trackMeta: toSyncTrackMeta(currentTrack),
                  positionSec: activeEl?.currentTime || currentTime,
                });
              }
              startPlaybackWithUrl(currentTrack, freshUrl, nextUsePlain);
            } else {
              activeEl.pause();
              setIsPlaying(false);
              if (multiSync.joined && !isApplyingRemoteSyncRef.current) {
                multiSync.emitCommand({
                  action: 'pause',
                  positionSec: activeEl.currentTime || currentTime,
                });
              }
            }
          })
          .catch((err) => {
            if (playbackAttemptRef.current !== attemptId) return;
            setIsPlaying(false);
            setAudioError(
              err instanceof Error ? err.message : 'Không thể xác thực lại Backblaze B2.'
            );
          });
        return;
      }
    }

    const streamUrl = getTrackAudioUrl(currentTrack);
    const usePlain = shouldUsePlainAudio(currentTrack, streamUrl);
    const activeEl = usePlain ? plainAudioRef.current : audioRef.current;
    if (!activeEl) return;

    if (activeEl.paused) {
      if (multiSync.joined && !isApplyingRemoteSyncRef.current) {
        multiSync.emitCommand({
          action: 'play',
          trackId: currentTrack.id,
          trackMeta: toSyncTrackMeta(currentTrack),
          positionSec: activeEl.currentTime || currentTime,
        });
      }
      startPlaybackWithUrl(currentTrack, streamUrl, usePlain);
    } else {
      activeEl.pause();
      setIsPlaying(false);
      if (multiSync.joined && !isApplyingRemoteSyncRef.current) {
        multiSync.emitCommand({
          action: 'pause',
          positionSec: activeEl.currentTime || currentTime,
        });
      }
    }
  }, [
    currentTime,
    currentTrack,
    dlnaCast,
    getTrackAudioUrl,
    multiSync,
    shouldUsePlainAudio,
    startPlaybackWithUrl,
    toSyncTrackMeta,
  ]);

  const handleNext = useCallback(() => {
    if (allTracks.length === 0) return;
    if (shuffle && allTracks.length > 1) {
      const candidates = allTracks.filter((t) => t.id !== currentTrack?.id);
      const randomTrack = candidates[Math.floor(Math.random() * candidates.length)];
      if (randomTrack) playTrack(randomTrack);
      return;
    }
    const idx = allTracks.findIndex((t) => t.id === currentTrack?.id);
    const nextIdx = idx === -1 ? 0 : (idx + 1) % allTracks.length;
    playTrack(allTracks[nextIdx]);
  }, [allTracks, currentTrack, shuffle, playTrack]);

  const handlePrev = useCallback(() => {
    if (allTracks.length === 0) return;
    const audioEl = getActiveAudioEl();
    if (audioEl && audioEl.currentTime > 3) {
      audioEl.currentTime = 0;
      if (multiSync.joined && !isApplyingRemoteSyncRef.current) {
        multiSync.emitCommand({ action: 'seek', positionSec: 0 });
      }
      return;
    }
    const idx = allTracks.findIndex((t) => t.id === currentTrack?.id);
    const prevIdx = idx <= 0 ? allTracks.length - 1 : idx - 1;
    playTrack(allTracks[prevIdx]);
  }, [allTracks, currentTrack, getActiveAudioEl, multiSync, playTrack]);

  const handleSeek = useCallback(
    (timeSec: number) => {
      const audioEl = getActiveAudioEl();
      if (!audioEl) return;
      audioEl.currentTime = timeSec;
      setCurrentTime(timeSec);
      if (multiSync.joined && !isApplyingRemoteSyncRef.current) {
        multiSync.emitCommand({ action: 'seek', positionSec: timeSec });
      }
    },
    [getActiveAudioEl, multiSync]
  );

  // Apply authoritative Multi-Device Sync room state (Online catalog + Same-Wi-Fi P2P Offline)
  useEffect(() => {
    if (!multiSync.joined) {
      lastAppliedSyncKeyRef.current = '';
      latestEventKeyRef.current = '';
      setSyncStatusNotice('');
      return;
    }
    const roomState = multiSync.roomState;
    if (!roomState || !roomState.trackId) return;

    const eventKey = `${roomState.roomId}:${roomState.trackId}:${roomState.isPlaying}:${roomState.updatedAtMs}:${roomState.updatedByClientId || ''}`;
    latestEventKeyRef.current = eventKey;
    if (lastAppliedSyncKeyRef.current === eventKey) return;

    const ownedLocalMatch = allTracks.find((t) => t.id === roomState.trackId);
    const sameOriginAlreadyActive =
      roomState.updatedByClientId === multiSync.clientId &&
      currentTrack?.id === roomState.trackId &&
      (lastAppliedSyncKeyRef.current !== '' || Boolean(ownedLocalMatch));
    if (sameOriginAlreadyActive) {
      lastAppliedSyncKeyRef.current = eventKey;
      return;
    }

    const buildRemoteOfflineTrack = (streamUrl: string): Track => {
      const meta = roomState.trackMeta!;
      const allowLanCover = isCapacitorNative() || window.location.protocol === 'http:';
      return {
        id: roomState.trackId!,
        title: meta.title || 'Nhạc offline cùng Wi-Fi',
        artist: meta.artist || 'Thiết bị trong phòng',
        album: meta.album || 'Nhạc offline P2P',
        duration: meta.duration || 0,
        format: meta.format || 'AUDIO',
        fileName: meta.fileName || `${roomState.trackId}.mp3`,
        fileSize: meta.fileSize || 0,
        source: 'offline',
        remoteStreamUrl: streamUrl,
        coverUrl: allowLanCover ? meta.lanCoverUrl || meta.coverUrl : meta.coverUrl,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
    };

    let targetTrack = ownedLocalMatch;
    if (ownedLocalMatch) {
      setRemoteSyncTrack(null);
      setSyncStatusNotice('');
    } else if (roomState.trackMeta?.source === 'offline') {
      const hostId = roomState.trackMeta.hostClientId || roomState.updatedByClientId || '';
      if (hostId && hostId !== multiSync.clientId) {
        remoteSyncHostMapRef.current.set(roomState.trackId, {
          hostClientId: hostId,
          format: roomState.trackMeta.format,
          fileName: roomState.trackMeta.fileName,
        });
      }
      if (remoteSyncTrack?.id === roomState.trackId && remoteSyncTrack.remoteStreamUrl) {
        targetTrack = remoteSyncTrack;
        setSyncStatusNotice('');
      } else {
        const cachedUrl = getCachedReceivedUrl(roomState.trackId, hostId);
        if (cachedUrl) {
          const p2pTrack = buildRemoteOfflineTrack(cachedUrl);
          setRemoteSyncTrack(p2pTrack);
          setSyncStatusNotice('');
          targetTrack = p2pTrack;
        } else {
          lastAppliedSyncKeyRef.current = eventKey;
          if (!hostId || hostId === multiSync.clientId) {
            setSyncStatusNotice('');
            setAudioError('Không tìm thấy thiết bị đang giữ tệp nhạc offline trong phòng Wi-Fi.');
            return;
          }

          [audioRef.current, plainAudioRef.current].forEach((el) => el?.pause());
          setIsPlaying(false);
          setAudioError('');
          setSyncStatusNotice(
            `Đang nhận trực tiếp qua Wi-Fi bài "${roomState.trackMeta.title}"...`
          );

          const requestedTrackId = roomState.trackId;
          const lanStreamUrl = roomState.trackMeta.lanStreamUrl;
          remoteSyncHostMapRef.current.set(requestedTrackId, {
            hostClientId: hostId,
            format: roomState.trackMeta.format,
            fileName: roomState.trackMeta.fileName,
          });
          void requestTrackP2p({
            hostClientId: hostId,
            trackId: requestedTrackId,
            lanStreamUrl,
            format: roomState.trackMeta.format,
            fileName: roomState.trackMeta.fileName,
          }).then((result) => {
            if (!multiSyncJoinedRef.current) return;
            const latestState = latestSyncRoomStateRef.current;
            if (!latestState || latestState.trackId !== requestedTrackId || !latestState.trackMeta) {
              return;
            }
            if (!result) {
              setSyncStatusNotice('');
              return;
            }

            const allowLanCover = isCapacitorNative() || window.location.protocol === 'http:';
            const meta = latestState.trackMeta;
            const p2pTrack: Track = {
              id: requestedTrackId,
              title: meta.title || 'Nhạc offline cùng Wi-Fi',
              artist: meta.artist || 'Thiết bị trong phòng',
              album: meta.album || 'Nhạc offline P2P',
              duration: meta.duration || 0,
              format: meta.format || 'AUDIO',
              fileName: meta.fileName || `${requestedTrackId}.mp3`,
              fileSize: meta.fileSize || 0,
              source: 'offline',
              remoteStreamUrl: result.url,
              coverUrl: allowLanCover ? meta.lanCoverUrl || meta.coverUrl : meta.coverUrl,
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            };

            lastAppliedSyncKeyRef.current = latestEventKeyRef.current;
            setRemoteSyncTrack(p2pTrack);
            setSyncStatusNotice('');
            setAudioError('');

            const targetPos = multiSync.estimateTargetPositionSec(latestState);
            isApplyingRemoteSyncRef.current = true;
            if (latestState.isPlaying) {
              playTrack(p2pTrack, { skipSyncEmit: true, startAtSec: targetPos });
            } else {
              setCurrentTrackId(p2pTrack.id);
              [audioRef.current, plainAudioRef.current].forEach((el) => el?.pause());
              setIsPlaying(false);
              pendingSeekSecRef.current = targetPos;
              setCurrentTime(targetPos);
            }
            window.setTimeout(() => {
              isApplyingRemoteSyncRef.current = false;
            }, 120);
          });
          return;
        }
      }
    }

    if (!targetTrack) {
      lastAppliedSyncKeyRef.current = eventKey;
      setSyncStatusNotice('');
      setAudioError(
        `Thiết bị khác đang phát "${roomState.trackMeta?.title || roomState.trackId}" nhưng máy này chưa có bài đó (hãy cập nhật Online).`
      );
      return;
    }

    lastAppliedSyncKeyRef.current = eventKey;
    const targetPos = multiSync.estimateTargetPositionSec(roomState);
    isApplyingRemoteSyncRef.current = true;

    const releaseGuard = () => {
      window.setTimeout(() => {
        isApplyingRemoteSyncRef.current = false;
      }, 120);
    };

    const currentUrl = currentTrack ? getTrackAudioUrl(currentTrack) : '';
    const nextUrl = getTrackAudioUrl(targetTrack);
    if (currentTrack?.id !== targetTrack.id || currentUrl !== nextUrl) {
      if (roomState.isPlaying) {
        playTrack(targetTrack, { skipSyncEmit: true, startAtSec: targetPos });
      } else {
        setCurrentTrackId(targetTrack.id);
        [audioRef.current, plainAudioRef.current].forEach((el) => el?.pause());
        setIsPlaying(false);
        pendingSeekSecRef.current = targetPos;
        setCurrentTime(targetPos);
      }
      releaseGuard();
      return;
    }

    if (dlnaCast.castConnected) {
      if (roomState.isPlaying !== dlnaCast.castPlaying) {
        dlnaCast.toggleCastPlayPause();
      }
      releaseGuard();
      return;
    }

    const activeEl = getActiveAudioEl();
    if (activeEl) {
      if (Math.abs(activeEl.currentTime - targetPos) > 0.7) {
        activeEl.currentTime = targetPos;
        setCurrentTime(targetPos);
      }
      if (roomState.isPlaying && activeEl.paused) {
        startPlaybackWithUrl(targetTrack, nextUrl, undefined, targetPos);
      } else if (!roomState.isPlaying && !activeEl.paused) {
        activeEl.pause();
        setIsPlaying(false);
      }
    }
    releaseGuard();
  }, [
    allTracks,
    currentTrack,
    dlnaCast,
    getActiveAudioEl,
    getCachedReceivedUrl,
    getTrackAudioUrl,
    multiSync,
    playTrack,
    remoteSyncTrack,
    requestTrackP2p,
    startPlaybackWithUrl,
  ]);

  const effectiveIsPlaying = dlnaCast.castConnected ? dlnaCast.castPlaying : isPlaying;

  // Media Session API for background playback, lock-screen metadata & headset/notification controls
  const mediaCallbacksRef = useRef({
    togglePlayPause,
    handleNext,
    handlePrev,
    handleSeek,
    currentTime: 0,
    duration: 0,
    effectiveIsPlaying: false,
  });
  mediaCallbacksRef.current = {
    togglePlayPause,
    handleNext,
    handlePrev,
    handleSeek,
    currentTime,
    duration,
    effectiveIsPlaying,
  };

  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    if (!currentTrack) {
      navigator.mediaSession.metadata = null;
      navigator.mediaSession.playbackState = 'none';
      return;
    }

    let artworkUrl = '';
    try {
      artworkUrl = new URL(resolveCoverUrl(currentTrack), window.location.origin).href;
    } catch {
      artworkUrl = '';
    }

    navigator.mediaSession.metadata = new MediaMetadata({
      title: currentTrack.title,
      artist: currentTrack.artist,
      album: currentTrack.album || 'TNhac',
      artwork: artworkUrl
        ? [
            { src: artworkUrl, sizes: '96x96' },
            { src: artworkUrl, sizes: '256x256' },
            { src: artworkUrl, sizes: '512x512' },
          ]
        : [],
    });
  }, [currentTrack]);

  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    navigator.mediaSession.playbackState = effectiveIsPlaying
      ? 'playing'
      : currentTrack
        ? 'paused'
        : 'none';
  }, [effectiveIsPlaying, currentTrack]);

  useEffect(() => {
    if (!('mediaSession' in navigator) || !('setPositionState' in navigator.mediaSession)) return;
    if (duration > 0 && Number.isFinite(duration) && currentTime >= 0 && currentTime <= duration) {
      try {
        navigator.mediaSession.setPositionState({
          duration,
          playbackRate: 1,
          position: currentTime,
        });
      } catch {
        // Ignore transient duration sync errors
      }
    }
  }, [currentTime, duration]);

  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;
    const safeSet = (action: MediaSessionAction, handler: MediaSessionActionHandler | null) => {
      try {
        ms.setActionHandler(action, handler);
      } catch {
        // Ignore unsupported actions
      }
    };

    safeSet('play', () => {
      if (!mediaCallbacksRef.current.effectiveIsPlaying) {
        mediaCallbacksRef.current.togglePlayPause();
      }
    });
    safeSet('pause', () => {
      if (mediaCallbacksRef.current.effectiveIsPlaying) {
        mediaCallbacksRef.current.togglePlayPause();
      }
    });
    safeSet('previoustrack', () => mediaCallbacksRef.current.handlePrev());
    safeSet('nexttrack', () => mediaCallbacksRef.current.handleNext());
    safeSet('seekto', (details) => {
      if (typeof details.seekTime === 'number') {
        mediaCallbacksRef.current.handleSeek(details.seekTime);
      }
    });
    safeSet('seekbackward', (details) => {
      const offset = details.seekOffset || 10;
      mediaCallbacksRef.current.handleSeek(
        Math.max(0, mediaCallbacksRef.current.currentTime - offset)
      );
    });
    safeSet('seekforward', (details) => {
      const offset = details.seekOffset || 10;
      const maxD = mediaCallbacksRef.current.duration || mediaCallbacksRef.current.currentTime + offset;
      mediaCallbacksRef.current.handleSeek(
        Math.min(maxD, mediaCallbacksRef.current.currentTime + offset)
      );
    });

    return () => {
      safeSet('play', null);
      safeSet('pause', null);
      safeSet('previoustrack', null);
      safeSet('nexttrack', null);
      safeSet('seekto', null);
      safeSet('seekbackward', null);
      safeSet('seekforward', null);
    };
  }, []);

  const handleCastButtonClick = () => {
    setCastModalOpen(true);
    if (!dlnaCast.castConnected && dlnaCast.devices.length === 0) {
      dlnaCast.scanDevices();
    }
  };

  const toggleFavorite = (trackId: string) => {
    setFavorites((prev) =>
      prev.includes(trackId) ? prev.filter((id) => id !== trackId) : [...prev, trackId]
    );
  };

  const cycleRepeatMode = () => {
    setRepeatMode((prev) => (prev === 'all' ? 'one' : prev === 'one' ? 'off' : 'all'));
  };

  // Offline Download / Folder Scanning Handlers
  const offlineKnownKeysRef = useRef<Set<string>>(
    new Set(offlineTracks.map((t) => getOfflineTrackKey(t)))
  );
  const offlineUpdateOnlyRef = useRef(false);

  const collectUniqueOfflineTracks = useCallback((incoming: Track[]): Track[] => {
    const unique: Track[] = [];
    for (const t of incoming) {
      const key = getOfflineTrackKey(t);
      if (offlineKnownKeysRef.current.has(key)) continue;
      offlineKnownKeysRef.current.add(key);
      unique.push(t);
    }
    return unique;
  }, []);

  const appendOfflineBatch = useCallback(
    (incomingBatch: Track[]): number => {
      if (incomingBatch.length === 0) return 0;
      const unique = collectUniqueOfflineTracks(incomingBatch);
      if (unique.length === 0) return 0;

      setOfflineTracks((prev) => [...unique, ...prev]);
      setRecentOfflineIds((ids) => [...unique.map((u) => u.id), ...ids].slice(0, 300));
      setOfflineScanLive((live) => ({
        addedCount: (live?.addedCount || 0) + unique.length,
        latestTitle: unique[unique.length - 1].title,
        recentTitles: [...unique.map((u) => u.title), ...(live?.recentTitles || [])].slice(0, 4),
      }));
      return unique.length;
    },
    [collectUniqueOfflineTracks]
  );

  const mergeOfflineTracks = (
    incoming: Track[],
    folderName: string,
    alreadyAddedCount = 0,
    updateOnly = false
  ) => {
    if (incoming.length === 0 && !updateOnly) {
      setOfflineScanLive(null);
      setOfflineMessage(`Không tìm thấy tệp nhạc nào trong "${folderName}".`);
      return;
    }
    const unique = collectUniqueOfflineTracks(incoming);
    if (unique.length > 0) {
      setOfflineTracks((prev) => [...unique, ...prev]);
      setRecentOfflineIds((ids) => [...unique.map((u) => u.id), ...ids].slice(0, 300));
      setOfflineScanLive((live) => ({
        addedCount: (live?.addedCount || 0) + unique.length,
        latestTitle: unique[unique.length - 1].title,
        recentTitles: [...unique.map((u) => u.title), ...(live?.recentTitles || [])].slice(0, 4),
      }));
    }
    const totalNew = alreadyAddedCount + unique.length;
    setOfflineFolderFilter('all');
    if (updateOnly) {
      if (totalNew > 0) {
        setOfflineMessage(`Đã cập nhật thêm ${totalNew} bài hát mới từ "${folderName}".`);
      } else {
        setOfflineScanLive(null);
        setOfflineMessage(
          `Danh sách đã đầy đủ, chưa có bài hát mới (${offlineTracksRef.current.length} bài hiện có).`
        );
      }
    } else {
      setOfflineMessage(`Đã quét ${incoming.length} bài hát từ "${folderName}".`);
    }
  };

  const resetOfflineFiltersForScan = () => {
    setOfflineFolderFilter('all');
    setFormatFilter('all');
    setSearchQuery('');
    setRecentOfflineIds([]);
    setOfflineScanLive({ addedCount: 0, latestTitle: '', recentTitles: [] });
  };

  const handleScanDownloadsFolder = async () => {
    offlineUpdateOnlyRef.current = false;
    setOfflineMessage('');
    resetOfflineFiltersForScan();
    setScanningOffline(true);
    let added = 0;
    try {
      if (isCapacitorNative()) {
        const res = await scanAllOfflineMusicNative((batch) => {
          added += appendOfflineBatch(batch);
        });
        const label =
          res.downloadsCount > 0
            ? `toàn bộ máy (${res.downloadsCount} bài trong Download)`
            : 'toàn bộ bộ nhớ thiết bị';
        mergeOfflineTracks(res.tracks, label, added);
        return;
      }

      const { tracks: scanned, folderName } = await scanDirectoryWithPicker((batch) => {
        added += appendOfflineBatch(batch);
      });
      mergeOfflineTracks(scanned, folderName, added);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setOfflineScanLive(null);
        setScanningOffline(false);
        return;
      }
      if (isCapacitorNative()) {
        const msg = err instanceof Error ? err.message : '';
        setOfflineMessage(
          msg && !/NATIVE_ONLY|UNIMPLEMENTED/i.test(msg)
            ? msg
            : 'Không thể quét tự động bộ nhớ. Hãy cấp quyền Âm thanh/Bộ nhớ cho TNhac hoặc thử "Quét thư mục".'
        );
        return;
      }
      // Fallback for iframe / Safari / mobile browsers where showDirectoryPicker is restricted
      folderInputRef.current?.click();
    } finally {
      setScanningOffline(false);
    }
  };

  const handleUpdateOfflineMusic = async () => {
    setOfflineMessage('');
    setOfflineScanLive({ addedCount: 0, latestTitle: '', recentTitles: [] });
    setScanningOffline(true);
    let added = 0;
    try {
      if (isCapacitorNative()) {
        const res = await scanAllOfflineMusicNative((batch) => {
          added += appendOfflineBatch(batch);
        });
        mergeOfflineTracks(res.tracks, 'bộ nhớ thiết bị', added, true);
        return;
      }

      const savedScan = await scanSavedDirectoryHandle((batch) => {
        added += appendOfflineBatch(batch);
      });
      if (savedScan) {
        mergeOfflineTracks(savedScan.tracks, savedScan.folderName, added, true);
        return;
      }

      const { tracks: scanned, folderName } = await scanDirectoryWithPicker((batch) => {
        added += appendOfflineBatch(batch);
      });
      mergeOfflineTracks(scanned, folderName, added, true);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setOfflineScanLive(null);
        setScanningOffline(false);
        return;
      }
      if (isCapacitorNative()) {
        const msg = err instanceof Error ? err.message : '';
        setOfflineMessage(
          msg && !/NATIVE_ONLY|UNIMPLEMENTED/i.test(msg)
            ? msg
            : 'Không thể cập nhật tự động. Hãy kiểm tra quyền Âm thanh/Bộ nhớ hoặc thử "Quét thư mục".'
        );
        return;
      }
      offlineUpdateOnlyRef.current = true;
      folderInputRef.current?.click();
    } finally {
      setScanningOffline(false);
    }
  };

  const handleScanSpecificFolder = async () => {
    offlineUpdateOnlyRef.current = false;
    setOfflineMessage('');
    resetOfflineFiltersForScan();
    setScanningOffline(true);
    let added = 0;
    try {
      if (isCapacitorNative()) {
        const { tracks: scanned, folderName } = await scanFolderNative((batch) => {
          added += appendOfflineBatch(batch);
        });
        mergeOfflineTracks(scanned, folderName, added);
        return;
      }

      const { tracks: scanned, folderName } = await scanDirectoryWithPicker((batch) => {
        added += appendOfflineBatch(batch);
      });
      mergeOfflineTracks(scanned, folderName, added);
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : '';
      if (
        (err instanceof DOMException && err.name === 'AbortError') ||
        errMsg === 'CANCELLED'
      ) {
        setOfflineScanLive(null);
        setScanningOffline(false);
        return;
      }
      if (isCapacitorNative()) {
        setOfflineMessage(
          errMsg && !/NATIVE_ONLY|UNIMPLEMENTED/i.test(errMsg)
            ? errMsg
            : 'Không thể mở trình chọn thư mục. Hãy thử bấm "Quét nhạc".'
        );
        return;
      }
      folderInputRef.current?.click();
    } finally {
      setScanningOffline(false);
    }
  };

  const handleFolderInputChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) {
      offlineUpdateOnlyRef.current = false;
      return;
    }
    const isUpdateOnly = offlineUpdateOnlyRef.current;
    offlineUpdateOnlyRef.current = false;
    setScanningOffline(true);
    setOfflineMessage('');
    if (!isUpdateOnly) {
      resetOfflineFiltersForScan();
    } else {
      setOfflineScanLive({ addedCount: 0, latestTitle: '', recentTitles: [] });
    }
    let added = 0;
    try {
      const files = Array.from(fileList);
      const firstRel = (files[0] as File & { webkitRelativePath?: string }).webkitRelativePath || '';
      const folderName = firstRel.includes('/') ? firstRel.split('/')[0] : 'Thư mục trên máy';
      const scanned = await filesToOfflineTracks(files, folderName, (batch) => {
        added += appendOfflineBatch(batch);
      });
      mergeOfflineTracks(scanned, folderName, added, isUpdateOnly);
    } finally {
      setScanningOffline(false);
      e.target.value = '';
    }
  };

  const handleClearOffline = () => {
    offlineTracks.forEach((t) => {
      if (t.localObjectUrl?.startsWith('blob:')) URL.revokeObjectURL(t.localObjectUrl);
      if (t.coverUrl?.startsWith('blob:')) URL.revokeObjectURL(t.coverUrl);
    });
    offlineKnownKeysRef.current.clear();
    try {
      localStorage.removeItem(OFFLINE_TRACKS_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
    clearOfflineCacheDB().catch(() => {});
    setOfflineTracks([]);
    setRecentOfflineIds([]);
    setOfflineScanLive(null);
    setOfflineFolderFilter('all');
    setOfflineMessage('Đã xóa danh sách nhạc Offline đã lưu.');
  };

  const surfaceStyle: CSSProperties = useMemo(() => {
    const alpha = Math.max(0.35, Math.min(1, appearance.surfaceOpacity / 100));
    const blur = appearance.wallpaperUrl ? Math.min(18, appearance.blurAmount) : 0;
    return {
      backgroundColor: `rgba(255, 255, 255, ${alpha})`,
      backdropFilter: blur > 0 ? `blur(${blur}px)` : undefined,
      WebkitBackdropFilter: blur > 0 ? `blur(${blur}px)` : undefined,
    };
  }, [appearance]);

  const handleTracksUpdated = useCallback(
    (nextTracks: Track[], nextB2?: B2ConfigStatus) => {
      applyServerTracks(nextTracks, nextB2);
    },
    [applyServerTracks]
  );

  return (
    <div className="relative min-h-screen text-slate-900 bg-white">
      {/* Custom Background Wallpaper & White Veil Layer */}
      {appearance.wallpaperUrl && (
        <div className="fixed inset-0 z-0 pointer-events-none overflow-hidden">
          <img
            src={appearance.wallpaperUrl}
            alt="Ảnh nền trình nghe nhạc"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
          <div
            className="absolute inset-0 transition-opacity duration-200"
            style={{
              backgroundColor: `rgba(255, 255, 255, ${appearance.whiteVeilOpacity / 100})`,
              backdropFilter:
                appearance.blurAmount > 0 ? `blur(${appearance.blurAmount}px)` : undefined,
              WebkitBackdropFilter:
                appearance.blurAmount > 0 ? `blur(${appearance.blurAmount}px)` : undefined,
            }}
          />
        </div>
      )}

      {/* Hidden HTML5 Audio Elements: CORS/WebAudio element + CORS-free Direct B2 element */}
      <audio
        ref={audioRef}
        playsInline
        crossOrigin="anonymous"
        preload="none"
        onPlay={() => {
          if (usePlainAudioRef.current) return;
          ensureAudioGraph();
          setIsPlaying(true);
        }}
        onPause={() => {
          if (usePlainAudioRef.current) return;
          setIsPlaying(false);
        }}
        onTimeUpdate={(e) => {
          if (usePlainAudioRef.current) return;
          setCurrentTime(e.currentTarget.currentTime);
        }}
        onLoadedMetadata={(e) => {
          if (usePlainAudioRef.current) return;
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setDuration(d);
          if (pendingSeekSecRef.current !== null) {
            e.currentTarget.currentTime = pendingSeekSecRef.current;
            setCurrentTime(pendingSeekSecRef.current);
            pendingSeekSecRef.current = null;
          }
        }}
        onEnded={() => {
          if (usePlainAudioRef.current) return;
          if (repeatMode === 'one' && audioRef.current) {
            audioRef.current.currentTime = 0;
            audioRef.current.play().catch(() => {});
            return;
          }
          if (repeatMode === 'off') {
            const idx = allTracks.findIndex((t) => t.id === currentTrack?.id);
            if (idx === allTracks.length - 1 && !shuffle) {
              setIsPlaying(false);
              return;
            }
          }
          handleNext();
        }}
        onError={(e) => {
          if (usePlainAudioRef.current || !e.currentTarget.getAttribute('src')) return;
          const curSrc = e.currentTarget.getAttribute('src') || '';
          void diagnoseAndHandleAudioFailure({
            track: currentTrack,
            streamUrl: curSrc,
            usePlain: false,
            mediaCode: e.currentTarget.error?.code,
            attemptId: playbackAttemptRef.current,
            retryFn: startPlaybackWithUrl,
          });
        }}
      />

      <audio
        ref={plainAudioRef}
        playsInline
        preload="none"
        onPlay={() => {
          if (!usePlainAudioRef.current) return;
          setIsPlaying(true);
        }}
        onPause={() => {
          if (!usePlainAudioRef.current) return;
          setIsPlaying(false);
        }}
        onTimeUpdate={(e) => {
          if (!usePlainAudioRef.current) return;
          setCurrentTime(e.currentTarget.currentTime);
        }}
        onLoadedMetadata={(e) => {
          if (!usePlainAudioRef.current) return;
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setDuration(d);
          if (pendingSeekSecRef.current !== null) {
            e.currentTarget.currentTime = pendingSeekSecRef.current;
            setCurrentTime(pendingSeekSecRef.current);
            pendingSeekSecRef.current = null;
          }
        }}
        onEnded={() => {
          if (!usePlainAudioRef.current) return;
          if (repeatMode === 'one' && plainAudioRef.current) {
            plainAudioRef.current.currentTime = 0;
            plainAudioRef.current.play().catch(() => {});
            return;
          }
          if (repeatMode === 'off') {
            const idx = allTracks.findIndex((t) => t.id === currentTrack?.id);
            if (idx === allTracks.length - 1 && !shuffle) {
              setIsPlaying(false);
              return;
            }
          }
          handleNext();
        }}
        onError={(e) => {
          if (!usePlainAudioRef.current || !e.currentTarget.getAttribute('src')) return;
          const curSrc = e.currentTarget.getAttribute('src') || '';
          void diagnoseAndHandleAudioFailure({
            track: currentTrack,
            streamUrl: curSrc,
            usePlain: true,
            mediaCode: e.currentTarget.error?.code,
            attemptId: playbackAttemptRef.current,
            retryFn: startPlaybackWithUrl,
          });
        }}
      />

      {/* Hidden inputs for offline folder / file scanning fallback */}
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
      <div className="relative z-10 min-h-screen flex flex-col">
        {/* Centered Top Bar */}
        <header style={surfaceStyle} className="sticky top-0 z-30 border-b border-slate-200/80">
          <div className="max-w-[1320px] mx-auto px-4 sm:px-6 h-16 grid grid-cols-[1fr_auto] sm:grid-cols-[1fr_auto_1fr] items-center gap-4">
            {/* Brand with Music Icon */}
            <button
              type="button"
              onClick={() => setActiveTab('player')}
              className="justify-self-start inline-flex items-center gap-2 text-xl font-extrabold tracking-tight text-slate-900 whitespace-nowrap shrink-0 hover:text-sky-700 transition-colors"
            >
              <span className="w-8 h-8 rounded-xl bg-sky-50 border border-sky-200/80 text-sky-600 flex items-center justify-center shrink-0">
                <Music2 className="w-4 h-4" />
              </span>
              <span>TNhac</span>
            </button>

            {/* Mathematically Centered TApp-style Nav Menu */}
            <nav
              aria-label="Điều hướng chính"
              className="hidden sm:inline-flex justify-self-center items-center gap-1 p-1 rounded-xl bg-slate-100/85 border border-slate-200/70"
            >
              <button
                type="button"
                onClick={() => setActiveTab('player')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-all whitespace-nowrap shrink-0 ${
                  activeTab === 'player'
                    ? 'bg-white text-sky-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <AudioLines className="w-3.5 h-3.5" />
                <span>Phát nhạc</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('library')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-all whitespace-nowrap shrink-0 ${
                  activeTab === 'library'
                    ? 'bg-white text-sky-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <ListMusic className="w-3.5 h-3.5" />
                <span>Nhạc Online</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('offline')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-all whitespace-nowrap shrink-0 ${
                  activeTab === 'offline'
                    ? 'bg-white text-sky-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <HardDrive className="w-3.5 h-3.5" />
                <span>Nhạc offline</span>
              </button>
            </nav>

            {/* Top-right DLNA / UPnP & Multi-Device Sync + Settings Buttons */}
            <div className="justify-self-end flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleCastButtonClick}
                aria-label="Phát qua DLNA/UPnP hoặc nhiều thiết bị"
                title={
                  dlnaCast.castConnected
                    ? `Đang phát DLNA tới ${dlnaCast.castDeviceName}`
                    : multiSync.joined
                      ? `Đang đồng bộ phòng ${multiSync.roomId} (${multiSync.clients.length} thiết bị)`
                      : 'Truyền nhạc qua DLNA/UPnP hoặc phát cùng lúc nhiều thiết bị'
                }
                className={`relative inline-flex items-center justify-center w-10 h-10 rounded-xl border transition-colors shrink-0 ${
                  dlnaCast.castConnected || multiSync.joined
                    ? 'border-sky-600 bg-sky-600 text-white shadow-xs'
                    : 'border-slate-200 bg-white/90 text-slate-700 hover:border-sky-300 hover:text-sky-700'
                }`}
              >
                <Cast className="w-4 h-4 shrink-0" />
                {multiSync.joined && multiSync.clients.length > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-4 h-4 px-1 rounded-full bg-emerald-500 text-white text-[10px] font-bold font-mono flex items-center justify-center">
                    {multiSync.clients.length}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                aria-label="Cài đặt Ảnh nền và Quản trị"
                title="Cài đặt Ảnh nền & Quản trị"
                className="hidden sm:inline-flex items-center justify-center w-10 h-10 rounded-xl border border-slate-200 bg-white/90 text-slate-700 hover:border-sky-300 hover:text-sky-700 transition-colors shrink-0"
              >
                <Settings className="w-4 h-4 shrink-0" />
              </button>
            </div>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 max-w-[1320px] w-full mx-auto px-4 sm:px-6 py-6">
          {activeTab === 'player' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
              {/* Focal Stage: TTPod Spectrum & Player Controls */}
              <section
                style={surfaceStyle}
                className="lg:col-span-7 rounded-2xl border border-slate-200/80 p-5 sm:p-7 flex flex-col justify-between gap-5 shadow-xs"
              >
                {/* Top Visualizer Toolbar */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100/90 overflow-x-auto max-w-full">
                    {(
                      [
                        { id: 'bars', label: 'Sóng cột' },
                        { id: 'wave', label: 'Sóng lượn' },
                        { id: 'disc', label: 'Đĩa xoay' },
                        { id: 'cover', label: 'Ảnh cover' },
                      ] as const
                    ).map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setVisualizerMode(item.id)}
                        className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                          visualizerMode === item.id
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>

                  {/* 5-Band EQ Selector */}
                  <div className="flex items-center gap-2">
                    <SlidersHorizontal className="w-3.5 h-3.5 text-slate-400" />
                    <select
                      aria-label="Chế độ âm thanh Equalizer"
                      value={eqPreset}
                      onChange={(e) => setEqPreset(e.target.value as EqPresetId)}
                      className="text-xs font-medium text-slate-700 bg-white/90 border border-slate-200 rounded-lg px-2.5 py-1.5 focus:outline-none focus:border-sky-600"
                    >
                      {Object.entries(EQ_PRESETS).map(([id, preset]) => (
                        <option key={id} value={id}>
                          EQ: {preset.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Real-time Spectrum / Waveform / Cover Stage */}
                <div className="rounded-xl border border-slate-100 bg-slate-50/40 px-2 py-2">
                  <TTPodVisualizer
                    analyser={analyserState}
                    isPlaying={isPlaying}
                    mode={visualizerMode}
                    coverUrl={resolveCoverUrl(currentTrack)}
                    trackTitle={currentTrack?.title || 'TNhac'}
                  />
                </div>

                {/* Collapsible Lyrics Strip */}
                <div className="border-t border-slate-100 pt-3">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-semibold text-slate-500">
                      Lời bài hát (LRC)
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowLyrics((v) => !v)}
                      className="text-xs font-medium text-sky-700 hover:underline"
                    >
                      {showLyrics ? 'Thu gọn' : 'Hiện lời'}
                    </button>
                  </div>
                  {showLyrics && (
                    <LyricsPanel
                      lyrics={currentTrack?.lyrics}
                      currentTime={currentTime}
                      onSeek={handleSeek}
                    />
                  )}
                </div>

                {(wifiP2pTransferStatus || syncStatusNotice) && (
                  <p className="text-xs text-sky-700 font-medium bg-sky-50 border border-sky-200 rounded-lg px-3 py-2">
                    {wifiP2pTransferStatus
                      ? wifiP2pTransferStatus.mode === 'sending'
                        ? `Đang truyền trực tiếp qua Wi-Fi sang thiết bị khác (${wifiP2pTransferStatus.progressPct}%)...`
                        : `Đang nhận trực tiếp qua Wi-Fi (${wifiP2pTransferStatus.progressPct}%)...`
                      : syncStatusNotice}
                  </p>
                )}

                {(audioError || wifiP2pError) && (
                  <p className="text-xs text-red-600 font-medium">
                    {audioError || wifiP2pError}
                  </p>
                )}

                {/* Progress Bar, Track Info Below Progress, and Centered Controls + Bottom-Right Favorite */}
                <div className="space-y-3 pt-2 border-t border-slate-100">
                  <div className="flex items-center gap-3">
                    <span className="text-xs font-mono text-slate-500 w-11 text-right tabular-nums">
                      {formatTime(currentTime)}
                    </span>
                    <input
                      type="range"
                      aria-label="Thanh tiến trình bài hát"
                      min={0}
                      max={duration > 0 ? duration : 100}
                      step={0.1}
                      value={Math.min(currentTime, duration > 0 ? duration : 100)}
                      onChange={(e) => handleSeek(Number(e.target.value))}
                      className="flex-1 ttpod-range"
                    />
                    <span className="text-xs font-mono text-slate-500 w-11 tabular-nums">
                      {formatTime(duration)}
                    </span>
                  </div>

                  {/* Active Track Title, Artist & Metadata below progress bar */}
                  {currentTrack ? (
                    <div className="text-center px-2 space-y-0.5">
                      <h1 className="text-base sm:text-lg font-bold text-slate-900 truncate">
                        {currentTrack.title}
                      </h1>
                      <p className="text-xs text-slate-500 truncate">
                        {currentTrack.artist}
                        <span aria-hidden="true"> · </span>
                        {currentTrack.format}
                        <span aria-hidden="true"> · </span>
                        <span className="font-mono">{formatFileSize(currentTrack.fileSize)}</span>
                      </p>
                    </div>
                  ) : (
                    <div className="py-1 text-center text-xs text-slate-400">
                      Chưa có bài hát nào trong thư viện.
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-2 pt-1">
                    {/* Left: Shuffle + Repeat */}
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => setShuffle((v) => !v)}
                        aria-label="Phát ngẫu nhiên"
                        className={`p-2 rounded-lg transition-colors ${
                          shuffle
                            ? 'text-sky-700 bg-sky-50'
                            : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
                        }`}
                      >
                        <Shuffle className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={cycleRepeatMode}
                        aria-label="Chế độ lặp lại"
                        className={`p-2 rounded-lg transition-colors ${
                          repeatMode !== 'off'
                            ? 'text-sky-700 bg-sky-50'
                            : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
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
                    </div>

                    {/* Center: Main Transport */}
                    <div className="flex items-center justify-center gap-2 sm:gap-3">
                      <button
                        type="button"
                        onClick={handlePrev}
                        aria-label="Bài trước"
                        className="p-2.5 rounded-xl text-slate-700 hover:bg-slate-100 transition-colors"
                      >
                        <SkipBack className="w-5 h-5" />
                      </button>
                      <button
                        type="button"
                        onClick={togglePlayPause}
                        aria-label={effectiveIsPlaying ? 'Tạm dừng' : 'Phát nhạc'}
                        disabled={!currentTrack}
                        className="w-12 h-12 rounded-full bg-sky-600 text-white hover:bg-sky-700 disabled:opacity-50 flex items-center justify-center shadow-sm transition-transform active:scale-95"
                      >
                        {effectiveIsPlaying ? (
                          <Pause className="w-5 h-5" />
                        ) : (
                          <Play className="w-5 h-5 ml-0.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={handleNext}
                        aria-label="Bài tiếp theo"
                        className="p-2.5 rounded-xl text-slate-700 hover:bg-slate-100 transition-colors"
                      >
                        <SkipForward className="w-5 h-5" />
                      </button>
                    </div>

                    {/* Right: Volume + Favorite Heart pinned at bottom-right corner */}
                    <div
                      ref={volumePopoverRef}
                      className="relative flex items-center justify-end gap-1.5 shrink-0"
                    >
                      {volumePopoverOpen && (
                        <div className="absolute bottom-full right-0 mb-2.5 w-64 rounded-2xl border border-slate-200 bg-white shadow-xl p-3.5 space-y-2.5 z-30">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-semibold text-slate-800">
                              Âm lượng{' '}
                              <span className="font-mono text-sky-700">
                                {Math.round((muted ? 0 : volume) * 100)}%
                              </span>
                            </span>
                            <button
                              type="button"
                              onClick={() => setMuted((m) => !m)}
                              className="px-2 py-1 text-[11px] font-medium rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
                            >
                              {muted || volume === 0 ? 'Bật tiếng' : 'Tắt tiếng'}
                            </button>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => stepVolume(-0.1)}
                              aria-label="Giảm âm lượng"
                              className="w-8 h-8 rounded-lg border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 active:scale-95 flex items-center justify-center shrink-0 transition-colors"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <input
                              type="range"
                              aria-label="Thanh trượt âm lượng"
                              min={0}
                              max={1}
                              step={0.02}
                              value={muted ? 0 : volume}
                              onChange={(e) => applyVolumeLevel(Number(e.target.value))}
                              className="flex-1 ttpod-range"
                            />
                            <button
                              type="button"
                              onClick={() => stepVolume(0.1)}
                              aria-label="Tăng âm lượng"
                              className="w-8 h-8 rounded-lg border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 active:scale-95 flex items-center justify-center shrink-0 transition-colors"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={() => setVolumePopoverOpen((v) => !v)}
                        aria-label="Điều chỉnh âm lượng"
                        aria-expanded={volumePopoverOpen}
                        className={`p-2 rounded-lg transition-colors ${
                          volumePopoverOpen
                            ? 'text-sky-700 bg-sky-50'
                            : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
                        }`}
                      >
                        {muted || volume === 0 ? (
                          <VolumeX className="w-4 h-4" />
                        ) : (
                          <Volume2 className="w-4 h-4" />
                        )}
                      </button>
                      <input
                        type="range"
                        aria-label="Âm lượng"
                        min={0}
                        max={1}
                        step={0.02}
                        value={muted ? 0 : volume}
                        onChange={(e) => applyVolumeLevel(Number(e.target.value))}
                        className="hidden sm:block w-20 md:w-24 ttpod-range"
                      />
                      <button
                        type="button"
                        disabled={!currentTrack}
                        onClick={() => currentTrack && toggleFavorite(currentTrack.id)}
                        aria-label={
                          currentTrack && favorites.includes(currentTrack.id)
                            ? 'Bỏ yêu thích'
                            : 'Thêm vào yêu thích'
                        }
                        className={`p-2 rounded-lg transition-colors disabled:opacity-40 ${
                          currentTrack && favorites.includes(currentTrack.id)
                            ? 'text-rose-600 bg-rose-50'
                            : 'text-slate-400 hover:text-rose-600 hover:bg-slate-100'
                        }`}
                      >
                        <Heart
                          className={`w-4 h-4 ${
                            currentTrack && favorites.includes(currentTrack.id)
                              ? 'fill-rose-500'
                              : ''
                          }`}
                        />
                      </button>
                    </div>
                  </div>
                </div>
              </section>

              {/* Right Column: Playlist Queue */}
              <section
                style={surfaceStyle}
                className="lg:col-span-5 rounded-2xl border border-slate-200/80 flex flex-col overflow-hidden shadow-xs"
              >
                <div className="px-5 py-4 border-b border-slate-100 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-base font-bold text-slate-900">Danh sách phát</h2>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono text-slate-500 tabular-nums">
                        {filteredQueueTracks.length} bài hát
                      </span>
                      <button
                        type="button"
                        disabled={refreshingOnline}
                        onClick={() => fetchTracks({ sync: true, silent: true })}
                        title="Cập nhật danh sách Online từ Backblaze B2"
                        aria-label="Cập nhật danh sách Online"
                        className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-500 hover:text-sky-700 hover:border-sky-200 disabled:opacity-50 transition-colors"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${refreshingOnline ? 'animate-spin text-sky-600' : ''}`}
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
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Tìm tên bài hát, ca sĩ, album..."
                      className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-slate-200 bg-white/90 text-slate-900 focus:outline-none focus:border-sky-600"
                    />
                  </div>

                  {/* Format Filter Strip directly under search */}
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                    {FORMAT_FILTER_OPTIONS.map((fmt) => (
                      <button
                        key={fmt.id}
                        type="button"
                        onClick={() => setFormatFilter(fmt.id)}
                        className={`px-2.5 py-1 text-[11px] font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                          formatFilter === fmt.id
                            ? 'border-sky-600 bg-sky-50 text-sky-700 font-semibold'
                            : 'border-slate-200 bg-white/80 text-slate-600 hover:border-slate-300'
                        }`}
                      >
                        {fmt.label}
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
                        onClick={() => setQueueFilter(tab.id)}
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
                </div>

                {/* Queue List (1-line title row + muted 2nd row metadata) */}
                <div className="flex-1 overflow-y-auto max-h-[520px] divide-y divide-slate-100">
                  {loadingTracks ? (
                    <div className="p-8 text-center text-xs text-slate-400">
                      Đang tải danh sách nhạc...
                    </div>
                  ) : tracksError ? (
                    <div className="p-8 text-center space-y-2">
                      <p className="text-xs text-red-600">{tracksError}</p>
                      <button
                        type="button"
                        onClick={() => fetchTracks({ sync: true })}
                        className="text-xs font-medium text-sky-700 hover:underline"
                      >
                        Thử tải lại
                      </button>
                    </div>
                  ) : filteredQueueTracks.length === 0 ? (
                    <div className="p-10 text-center space-y-2">
                      <Music2 className="w-6 h-6 text-slate-300 mx-auto" />
                      <p className="text-xs text-slate-500">
                        Không tìm thấy bài hát phù hợp.
                      </p>
                      {queueFilter === 'offline' && (
                        <button
                          type="button"
                          onClick={() => setActiveTab('offline')}
                          className="text-xs font-semibold text-sky-700 hover:underline"
                        >
                          Quét nhạc trên máy ngay
                        </button>
                      )}
                    </div>
                  ) : (
                    filteredQueueTracks.map((track, idx) => {
                      const isActive = currentTrack?.id === track.id;
                      const isFav = favorites.includes(track.id);
                      return (
                        <div
                          key={track.id}
                          className={`px-4 py-2.5 flex items-center gap-3 transition-colors ${
                            isActive ? 'bg-sky-50/80' : 'hover:bg-slate-50/80'
                          }`}
                        >
                          <span className="w-6 text-xs font-mono text-slate-400 text-right shrink-0 tabular-nums">
                            {isActive && isPlaying ? '▶' : String(idx + 1).padStart(2, '0')}
                          </span>

                          <button
                            type="button"
                            onClick={() => playTrack(track)}
                            className="min-w-0 flex-1 text-left"
                          >
                            <p
                              className={`text-sm truncate leading-snug ${
                                isActive
                                  ? 'font-semibold text-sky-700'
                                  : 'font-medium text-slate-900'
                              }`}
                            >
                              {track.title}
                            </p>
                            <p className="text-[11px] text-slate-400 truncate mt-0.5">
                              {track.artist} · {track.format} · {formatFileSize(track.fileSize)}
                            </p>
                          </button>

                          {track.duration > 0 && (
                            <span className="text-[11px] font-mono text-slate-400 shrink-0 tabular-nums">
                              {formatTime(track.duration)}
                            </span>
                          )}

                          <button
                            type="button"
                            onClick={() => toggleFavorite(track.id)}
                            aria-label="Yêu thích"
                            className="p-1.5 text-slate-400 hover:text-rose-600 transition-colors shrink-0"
                          >
                            <Heart
                              className={`w-3.5 h-3.5 ${
                                isFav ? 'fill-rose-500 text-rose-500' : ''
                              }`}
                            />
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              </section>
            </div>
          )}

          {activeTab === 'library' && (
            <section
              style={surfaceStyle}
              className="rounded-2xl border border-slate-200/80 overflow-hidden shadow-xs"
            >
              <div className="px-6 py-5 border-b border-slate-100 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h1 className="text-xl font-bold text-slate-900">Nhạc Online</h1>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {tracks.length} bài hát Online
                      {b2Status.configured && b2Status.bucketName
                        ? ` · Backblaze B2 (${b2Status.bucketName})`
                        : ''}
                    </p>
                    <div className="mt-2 space-y-1.5 max-w-md">
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-600 tabular-nums">
                        <span>
                          Tổng:{' '}
                          <strong className="font-semibold text-slate-800">
                            {formatGb(onlineStorageStats.totalBytes)}
                          </strong>
                        </span>
                        <span aria-hidden="true" className="text-slate-300">
                          ·
                        </span>
                        <span>
                          Đã dùng:{' '}
                          <strong className="font-semibold text-sky-700">
                            {formatMbAndGb(onlineStorageStats.usedBytes)}
                          </strong>
                        </span>
                        <span aria-hidden="true" className="text-slate-300">
                          ·
                        </span>
                        <span>
                          Còn:{' '}
                          <strong className="font-semibold text-emerald-700">
                            {formatGb(onlineStorageStats.remainingBytes)}
                          </strong>
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden border border-slate-200/60">
                        <div
                          className="h-full bg-sky-600 rounded-full transition-all duration-300"
                          style={{
                            width: `${onlineStorageStats.usedBytes > 0 ? Math.max(2, onlineStorageStats.usedPercent) : 0}%`,
                          }}
                        />
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={refreshingOnline}
                    onClick={() => fetchTracks({ sync: true, silent: true })}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:text-sky-700 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${refreshingOnline ? 'animate-spin text-sky-600' : ''}`}
                    />
                    <span>{refreshingOnline ? 'Đang cập nhật...' : 'Cập nhật Online'}</span>
                  </button>
                </div>

                {/* Search Input + Format Filter Menu underneath */}
                <div className="space-y-2.5">
                  <div className="relative max-w-md">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Tìm bài hát Online theo tên, ca sĩ..."
                      className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-slate-200 bg-white text-slate-900 focus:outline-none focus:border-sky-600"
                    />
                  </div>

                  {/* Format Filter Strip directly under search */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs text-slate-400 mr-1">Định dạng:</span>
                    {FORMAT_FILTER_OPTIONS.map((fmt) => (
                      <button
                        key={fmt.id}
                        type="button"
                        onClick={() => setFormatFilter(fmt.id)}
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

              {loadingTracks ? (
                <div className="p-12 text-center text-sm text-slate-400">
                  Đang tải danh sách Nhạc Online...
                </div>
              ) : filteredOnlineTracks.length === 0 ? (
                <div className="p-12 text-center space-y-3">
                  <Music2 className="w-8 h-8 text-slate-300 mx-auto" />
                  <p className="text-sm text-slate-500">
                    {tracks.length === 0
                      ? 'Chưa có bài hát Online nào. Vào Cài đặt → Quản trị để đồng bộ hoặc tải nhạc lên.'
                      : 'Không có bài hát Online nào khớp với bộ lọc hiện tại.'}
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {filteredOnlineTracks.map((track, idx) => {
                    const isActive = currentTrack?.id === track.id;
                    const isFav = favorites.includes(track.id);
                    return (
                      <div
                        key={track.id}
                        className={`px-5 py-3 flex items-center gap-3 transition-colors ${
                          isActive ? 'bg-sky-50/75' : 'hover:bg-slate-50/80'
                        }`}
                      >
                        <span className="w-6 text-xs font-mono text-slate-400 text-right shrink-0 tabular-nums">
                          {isActive && isPlaying ? '▶' : String(idx + 1).padStart(2, '0')}
                        </span>

                        <button
                          type="button"
                          onClick={() => {
                            playTrack(track);
                            setActiveTab('player');
                          }}
                          className="min-w-0 flex-1 text-left"
                        >
                          <p
                            className={`text-sm truncate leading-snug ${
                              isActive ? 'text-sky-700 font-semibold' : 'text-slate-900 font-medium'
                            }`}
                          >
                            {track.title}
                          </p>
                          <p className="text-[11px] text-slate-400 truncate mt-0.5">
                            {track.artist} · {track.format} · {formatFileSize(track.fileSize)}
                          </p>
                        </button>

                        {track.duration > 0 && (
                          <span className="text-[11px] font-mono text-slate-400 shrink-0 tabular-nums">
                            {formatTime(track.duration)}
                          </span>
                        )}

                        <button
                          type="button"
                          onClick={() => toggleFavorite(track.id)}
                          aria-label="Yêu thích"
                          className="p-1.5 text-slate-400 hover:text-rose-600 transition-colors shrink-0"
                        >
                          <Heart
                            className={`w-3.5 h-3.5 ${
                              isFav ? 'fill-rose-500 text-rose-500' : ''
                            }`}
                          />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {activeTab === 'offline' && (
            <section
              style={surfaceStyle}
              className="rounded-2xl border border-slate-200/80 overflow-hidden shadow-xs"
            >
              <div className="px-6 py-5 border-b border-slate-100 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h1 className="text-xl font-bold text-slate-900">Nhạc offline trên máy</h1>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {offlineMessage ||
                        `${offlineTracks.length} bài hát · Phát trực tiếp không cần mạng`}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={scanningOffline}
                      onClick={handleScanDownloadsFolder}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl bg-sky-600 text-white hover:bg-sky-700 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                    >
                      <FolderSearch className="w-3.5 h-3.5" />
                      <span>{scanningOffline ? 'Đang quét...' : 'Quét nhạc'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={scanningOffline}
                      onClick={handleUpdateOfflineMusic}
                      title="Kiểm tra và chỉ thêm các bài hát mới vào danh sách đã lưu"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl border border-sky-200 bg-sky-50 text-sky-700 hover:bg-sky-100 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${scanningOffline ? 'animate-spin' : ''}`} />
                      <span>Cập nhật</span>
                    </button>

                    <button
                      type="button"
                      disabled={scanningOffline}
                      onClick={handleScanSpecificFolder}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:text-sky-700 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                    >
                      <FolderOpen className="w-3.5 h-3.5 text-sky-600" />
                      <span>Quét thư mục</span>
                    </button>

                    {offlineTracks.length > 0 && (
                      <button
                        type="button"
                        onClick={handleClearOffline}
                        className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium rounded-xl border border-slate-200 bg-white text-red-600 hover:bg-red-50 transition-colors whitespace-nowrap shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Xóa Offline</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Search Input + Format Filter Strip */}
                <div className="space-y-2.5">
                  <div className="relative max-w-md">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Tìm bài hát offline theo tên, ca sĩ..."
                      className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-slate-200 bg-white text-slate-900 focus:outline-none focus:border-sky-600"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs text-slate-400 mr-1">Định dạng:</span>
                    {FORMAT_FILTER_OPTIONS.map((fmt) => (
                      <button
                        key={fmt.id}
                        type="button"
                        onClick={() => setFormatFilter(fmt.id)}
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

                  {/* Visual Folder Filter Strip for scanned offline folders */}
                  {offlineFolders.length > 0 && (
                    <div className="flex items-center gap-1.5 overflow-x-auto pt-1 pb-0.5">
                      <span className="text-xs text-slate-400 mr-1 shrink-0">Thư mục:</span>
                      <button
                        type="button"
                        onClick={() => setOfflineFolderFilter('all')}
                        className={`px-2.5 py-1 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                          offlineFolderFilter === 'all'
                            ? 'border-sky-600 bg-sky-50 text-sky-700 font-semibold'
                            : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                        }`}
                      >
                        Tất cả ({offlineTracks.length})
                      </button>
                      {offlineFolders.map((folder) => (
                        <button
                          key={folder.name}
                          type="button"
                          onClick={() => setOfflineFolderFilter(folder.name)}
                          className={`px-2.5 py-1 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                            offlineFolderFilter === folder.name
                              ? 'border-sky-600 bg-sky-50 text-sky-700 font-semibold'
                              : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                          }`}
                        >
                          {folder.name} ({folder.count})
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {(scanningOffline || (offlineScanLive && offlineScanLive.addedCount > 0)) && (
                <div
                  className={`px-6 py-3 border-b flex flex-wrap items-center justify-between gap-2 text-xs ${
                    scanningOffline
                      ? 'bg-sky-50/80 border-sky-100 text-sky-900'
                      : 'bg-emerald-50/75 border-emerald-100 text-emerald-800'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {scanningOffline ? (
                      <Loader2 className="w-4 h-4 text-sky-600 animate-spin shrink-0" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <p className="font-semibold truncate">
                        {scanningOffline
                          ? offlineScanLive && offlineScanLive.addedCount > 0
                            ? `Đang quét nhạc... Đã thêm ${offlineScanLive.addedCount} bài vào danh sách`
                            : 'Đang tìm kiếm tệp nhạc trên thiết bị...'
                          : `Đã thêm trực tiếp ${offlineScanLive?.addedCount || 0} bài hát mới vào danh sách`}
                      </p>
                      {offlineScanLive && offlineScanLive.recentTitles.length > 0 && (
                        <p className="text-[11px] opacity-80 truncate">
                          Vừa thêm: {offlineScanLive.recentTitles.join(' · ')}
                        </p>
                      )}
                    </div>
                  </div>
                  <span className="font-mono text-[11px] font-semibold shrink-0">
                    Tổng: {offlineTracks.length} bài
                  </span>
                </div>
              )}

              {filteredOfflineTracks.length === 0 ? (
                <div className="p-12 text-center space-y-3">
                  <HardDrive className="w-8 h-8 text-slate-300 mx-auto" />
                  <p className="text-sm text-slate-500">
                    {offlineTracks.length === 0
                      ? 'Chưa có bài hát Offline nào. Bấm "Quét nhạc" để quét toàn bộ máy hoặc "Quét thư mục" để chọn thư mục riêng.'
                      : 'Không có bài hát Offline nào khớp với bộ lọc hiện tại.'}
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {filteredOfflineTracks.map((track, idx) => {
                    const isActive = currentTrack?.id === track.id;
                    const isFav = favorites.includes(track.id);
                    const isNewlyAdded = recentOfflineIds.includes(track.id);
                    return (
                      <div
                        key={track.id}
                        className={`px-5 py-3 flex items-center gap-3 transition-colors ${
                          isActive
                            ? 'bg-sky-50/75'
                            : isNewlyAdded
                              ? 'bg-emerald-50/40 hover:bg-slate-50/80'
                              : 'hover:bg-slate-50/80'
                        }`}
                      >
                        <span className="w-6 text-xs font-mono text-slate-400 text-right shrink-0 tabular-nums">
                          {isActive && isPlaying ? '▶' : String(idx + 1).padStart(2, '0')}
                        </span>

                        <button
                          type="button"
                          onClick={() => {
                            playTrack(track);
                            setActiveTab('player');
                          }}
                          className="min-w-0 flex-1 text-left"
                        >
                          <p
                            className={`text-sm truncate leading-snug ${
                              isActive ? 'text-sky-700 font-semibold' : 'text-slate-900 font-medium'
                            }`}
                          >
                            {track.title}
                          </p>
                          <p className="text-[11px] text-slate-400 truncate mt-0.5">
                            {track.artist} · {track.format} · {formatFileSize(track.fileSize)}
                          </p>
                        </button>

                        {isNewlyAdded && (
                          <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-100/80 px-1.5 py-0.5 rounded shrink-0">
                            Mới
                          </span>
                        )}

                        {track.duration > 0 && (
                          <span className="text-[11px] font-mono text-slate-400 shrink-0 tabular-nums">
                            {formatTime(track.duration)}
                          </span>
                        )}

                        <button
                          type="button"
                          onClick={() => toggleFavorite(track.id)}
                          aria-label="Yêu thích"
                          className="p-1.5 text-slate-400 hover:text-rose-600 transition-colors shrink-0"
                        >
                          <Heart
                            className={`w-3.5 h-3.5 ${
                              isFav ? 'fill-rose-500 text-rose-500' : ''
                            }`}
                          />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {activeTab === 'admin' && (
            <AdminPanel
              adminToken={adminToken}
              adminUsername={adminUsername}
              tracks={tracks}
              b2Status={b2Status}
              surfaceStyle={surfaceStyle}
              onLoginSuccess={(token, user) => {
                setAdminToken(token);
                setAdminUsername(user);
              }}
              onLogout={() => {
                setAdminToken(null);
                setAdminUsername(null);
              }}
              onTracksUpdated={handleTracksUpdated}
              onSelectTrackToPlay={(track) => {
                playTrack(track);
                setActiveTab('player');
              }}
              onServerUrlChanged={() => fetchTracks({ sync: true })}
            />
          )}
        </main>

        {/* Muted bottom footer credit */}
        <footer className="py-4 pb-20 sm:pb-5 px-4 text-center text-xs text-slate-400/80 flex flex-wrap items-center justify-center gap-2 select-none">
          <span>Deside by Trường</span>
        </footer>

        {/* Compact Mini Transport Bar when browsing Library, Offline, or Admin */}
        {activeTab !== 'player' && currentTrack && (
          <div
            style={surfaceStyle}
            className="sticky bottom-14 sm:bottom-0 z-30 border-t border-slate-200/80"
          >
            <div className="max-w-[1320px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
              <button
                type="button"
                onClick={() => setActiveTab('player')}
                className="flex items-center gap-3 min-w-0 text-left"
              >
                <img
                  src={resolveCoverUrl(currentTrack)}
                  alt={currentTrack.title}
                  referrerPolicy="no-referrer"
                  onError={(e) => {
                    e.currentTarget.src = DEFAULT_COVER;
                  }}
                  className="w-10 h-10 rounded-lg object-cover border border-slate-200 shrink-0"
                />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 truncate">
                    {currentTrack.title}
                  </p>
                  <p className="text-xs text-slate-500 truncate">{currentTrack.artist}</p>
                </div>
              </button>

              <div className="flex items-center gap-2 shrink-0">
                <span className="hidden sm:inline text-xs font-mono text-slate-400 mr-2">
                  {formatTime(currentTime)} / {formatTime(duration)}
                </span>
                <button
                  type="button"
                  onClick={handlePrev}
                  aria-label="Bài trước"
                  className="p-2 text-slate-600 hover:text-slate-900"
                >
                  <SkipBack className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={togglePlayPause}
                  aria-label={effectiveIsPlaying ? 'Tạm dừng' : 'Phát nhạc'}
                  className="w-9 h-9 rounded-full bg-sky-600 text-white hover:bg-sky-700 flex items-center justify-center"
                >
                  {effectiveIsPlaying ? (
                    <Pause className="w-4 h-4" />
                  ) : (
                    <Play className="w-4 h-4 ml-0.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleNext}
                  aria-label="Bài tiếp theo"
                  className="p-2 text-slate-600 hover:text-slate-900"
                >
                  <SkipForward className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* TApp-style Bottom Tab Bar on Mobile */}
        <nav
          style={surfaceStyle}
          aria-label="Thanh tab ứng dụng"
          className="sm:hidden fixed bottom-0 inset-x-0 z-50 h-14 border-t border-slate-200/80 grid grid-cols-4"
        >
          <button
            type="button"
            onClick={() => {
              setSettingsOpen(false);
              setActiveTab('player');
            }}
            className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
              !settingsOpen && activeTab === 'player' ? 'text-sky-700 font-semibold' : 'text-slate-500'
            }`}
          >
            <AudioLines className="w-4 h-4" />
            <span>Phát nhạc</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setSettingsOpen(false);
              setActiveTab('library');
            }}
            className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
              !settingsOpen && activeTab === 'library' ? 'text-sky-700 font-semibold' : 'text-slate-500'
            }`}
          >
            <ListMusic className="w-4 h-4" />
            <span>Nhạc Online</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setSettingsOpen(false);
              setActiveTab('offline');
            }}
            className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
              !settingsOpen && activeTab === 'offline' ? 'text-sky-700 font-semibold' : 'text-slate-500'
            }`}
          >
            <HardDrive className="w-4 h-4" />
            <span>Nhạc offline</span>
          </button>
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
              settingsOpen || activeTab === 'admin' ? 'text-sky-700 font-semibold' : 'text-slate-500'
            }`}
          >
            <Settings className="w-4 h-4" />
            <span>Cài đặt</span>
          </button>
        </nav>
      </div>

      {/* Cài đặt Drawer (Ảnh nền & Trong suốt + Quản trị) */}
      <AppearanceDrawer
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={appearance}
        onChange={setAppearance}
        adminAuthenticated={Boolean(adminToken)}
        adminUsername={adminUsername}
        b2Status={b2Status}
        onOpenAdmin={() => setActiveTab('admin')}
        onServerUrlChanged={() => fetchTracks({ sync: true })}
      />

      {/* DLNA / UPnP & Multi-Device Sync Modal */}
      <CastModal
        open={castModalOpen}
        onClose={() => setCastModalOpen(false)}
        currentTrack={currentTrack}
        dlnaDevices={dlnaCast.devices}
        dlnaScanning={dlnaCast.scanning}
        dlnaProbing={dlnaCast.probing}
        castConnected={dlnaCast.castConnected}
        castDeviceName={dlnaCast.castDeviceName}
        connectedDeviceId={dlnaCast.connectedDevice?.id}
        castPlaying={dlnaCast.castPlaying}
        castVolume={dlnaCast.castVolume}
        castStatusText={dlnaCast.castStatusText}
        hasRenderingVolumeControl={Boolean(dlnaCast.connectedDevice?.renderingControlUrl)}
        onScanDlna={dlnaCast.scanDevices}
        onProbeDlna={dlnaCast.probeDevice}
        onPlayOnDlna={async (device) => {
          if (!currentTrack) return false;
          if (isDirectB2Active() && currentTrack.source === 'b2' && !hasValidDirectB2Session()) {
            await ensureDirectB2Session().catch(() => {});
          }
          const audioUrl = getCastAudioUrl(currentTrack);
          const coverUrl = resolveCoverUrl(currentTrack);
          return dlnaCast.playOnDlnaDevice(device, currentTrack, audioUrl, coverUrl);
        }}
        onToggleCastPlayPause={dlnaCast.toggleCastPlayPause}
        onChangeCastVolume={dlnaCast.setCastVolumeLevel}
        onStopCasting={() => {
          dlnaCast.stopCasting();
        }}
        syncClientId={multiSync.clientId}
        syncJoined={multiSync.joined}
        syncConnecting={multiSync.connecting}
        syncWsConnected={multiSync.wsConnected}
        syncRoomId={multiSync.roomId}
        syncDeviceName={multiSync.deviceName}
        syncClients={multiSync.clients}
        syncRoomState={multiSync.roomState}
        syncError={multiSync.syncError}
        wifiP2pStatus={wifiP2pTransferStatus}
        onJoinSyncRoom={(roomIdInput, nameInput) => {
          const activeEl = getActiveAudioEl();
          multiSync.joinRoom({
            roomId: roomIdInput,
            deviceName: nameInput,
            initialTrack: currentTrack ? toSyncTrackMeta(currentTrack) : null,
            initialPositionSec: activeEl?.currentTime ?? currentTime,
            initialIsPlaying: effectiveIsPlaying,
          });
        }}
        onLeaveSyncRoom={() => {
          clearWifiP2pCache();
          remoteSyncHostMapRef.current.clear();
          setRemoteSyncTrack(null);
          setSyncStatusNotice('');
          multiSync.leaveRoom();
        }}
      />
    </div>
  );
}
