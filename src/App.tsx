import {
  AudioLines,
  Cast,
  Cloud,
  FolderSearch,
  HardDrive,
  Heart,
  ListMusic,
  Music2,
  Pause,
  Play,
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
  Users,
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
import { MarioSeekbar } from './components/MarioSeekbar';
import { MarqueeText } from './components/MarqueeText';
import { TrackCoverImage } from './components/TrackCoverImage';
import { TTPodVisualizer } from './components/TTPodVisualizer';
import { useDlnaCast } from './hooks/useDlnaCast';
import { useMultiDeviceSync, type RoomPlaybackState } from './hooks/useMultiDeviceSync';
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
import { readJsonResponse, resolveApiUrl } from './utils/api';
import {
  directB2FetchAudioBlobUrl,
  directB2SyncTracks,
  loadCachedDirectB2Tracks,
  loadDirectB2Credentials,
} from './utils/directB2';
import {
  formatBitAndKhz,
  formatFileSize,
  formatGb,
  formatMbAndGb,
  formatTime,
  isHiFiTrack,
  isHiResAudio,
  isLosslessAudio,
} from './utils/format';
import {
  clearOfflineIdb,
  filesToOfflineTracks,
  getOfflineTrackBlob,
  loadOfflineTracksFromIdb,
  rebindNativeProxyTracks,
  scanDirectoryWithPicker,
  type OfflineScanProgress,
} from './utils/offlineScanner';

type AppTab = 'player' | 'library' | 'offline' | 'admin';
type QueueFilter = 'all' | 'online' | 'offline' | 'favorites';
type LibrarySourceTab = 'all' | 'online' | 'offline';

const DEFAULT_APPEARANCE: AppearanceSettings = {
  wallpaperUrl: '',
  whiteVeilOpacity: 85,
  surfaceOpacity: 92,
  blurAmount: 10,
  defaultCoverUrl: '',
  defaultCoverOpacity: 100,
  defaultCoverScale: 100,
  defaultCoverOffsetX: 0,
  defaultCoverOffsetY: 0,
};

const APPEARANCE_STORAGE_KEY = 'ttpod_white_appearance_v1';
const FAVORITES_STORAGE_KEY = 'ttpod_white_favorites_v1';

const EQ_PRESETS: Record<EqPresetId, { label: string; gains: number[] }> = {
  flat: { label: 'Mặc định', gains: [0, 0, 0, 0, 0] },
  bass: { label: 'Bass ấm', gains: [5, 3, 0, -1, 1] },
  crystal: { label: 'Trong trẻo', gains: [1, 0, 2, 4, 5] },
  acoustic: { label: 'Acoustic', gains: [3, 1, 2, 3, 2] },
  vocal: { label: 'Giọng hát', gains: [-2, 1, 4, 3, 0] },
};

const EQ_FREQUENCIES = [60, 230, 910, 3600, 14000];

const FORMAT_FILTER_OPTIONS: Array<{ id: FormatFilter; label: string }> = [
  { id: 'all', label: 'Tất cả định dạng' },
  { id: 'mp3', label: 'MP3' },
  { id: 'flac', label: 'FLAC' },
  { id: 'wav', label: 'WAV' },
  { id: 'm4a', label: 'M4A / AAC' },
  { id: 'ogg', label: 'OGG' },
  { id: '320', label: '320 / Lossless' },
  { id: '128', label: '128k' },
];

const OFFLINE_FORMAT_FILTER_OPTIONS: Array<{ id: FormatFilter; label: string }> = [
  { id: 'hifi', label: 'Hi-Fi' },
  ...FORMAT_FILTER_OPTIONS,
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

function estimateBitrateKbps(track: Track): number {
  if (track.bitrateKbps && track.bitrateKbps > 0) return track.bitrateKbps;
  if (track.duration > 0 && track.fileSize > 0) {
    return (track.fileSize * 8) / (track.duration * 1000);
  }
  return 0;
}

function matchesFormatFilter(track: Track, filter: FormatFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'hifi') return isHiFiTrack(track);
  const fmt = track.format.toLowerCase();
  if (filter === 'mp3') return fmt === 'mp3';
  if (filter === 'flac') return fmt === 'flac';
  if (filter === 'wav') return fmt === 'wav';
  if (filter === 'm4a') return fmt === 'm4a' || fmt === 'aac' || fmt === 'mp4' || fmt === 'alac';
  if (filter === 'ogg') return fmt === 'ogg' || fmt === 'opus';
  if (filter === '320') {
    if (fmt === 'flac' || fmt === 'wav' || fmt === 'alac') return true;
    if (/320/.test(track.fileName) || /320/.test(track.title)) return true;
    return estimateBitrateKbps(track) >= 290;
  }
  if (filter === '128') {
    const kbps = estimateBitrateKbps(track);
    if (kbps > 0) return kbps <= 160;
    return /128/.test(track.fileName) || /128/.test(track.title);
  }
  return true;
}

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('player');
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
  const [loadingTracks, setLoadingTracks] = useState(true);
  const [tracksError, setTracksError] = useState('');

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
  const [currentTrackId, setCurrentTrackId] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [trackEnded, setTrackEnded] = useState(false);
  const [volume, setVolume] = useState(0.85);
  const [muted, setMuted] = useState(false);
  const [showVolumePopover, setShowVolumePopover] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  const [repeatMode, setRepeatMode] = useState<RepeatMode>('all');
  const [audioError, setAudioError] = useState('');
  const [useCorsFallback, setUseCorsFallback] = useState(false);

  // Visualizer & EQ state
  const [visualizerMode, setVisualizerMode] = useState<VisualizerMode>('bars');
  const [eqPreset, setEqPreset] = useState<EqPresetId>('flat');
  const [showLyrics, setShowLyrics] = useState(false);

  // Search, Filters & Favorites
  const [searchQuery, setSearchQuery] = useState('');
  const [queueFilter, setQueueFilter] = useState<QueueFilter>('all');
  const [librarySourceTab, setLibrarySourceTab] = useState<LibrarySourceTab>('all');
  const [formatFilter, setFormatFilter] = useState<FormatFilter>('all');
  const [favorites, setFavorites] = useState<string[]>(loadSavedFavorites);

  // Settings & Cast Modal
  const [appearance, setAppearance] = useState<AppearanceSettings>(loadSavedAppearance);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [castModalOpen, setCastModalOpen] = useState(false);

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
  const suppressingSyncBroadcastRef = useRef(false);

  const getActiveAudioEl = useCallback(() => {
    return useCorsFallback ? plainAudioRef.current : audioRef.current;
  }, [useCorsFallback]);

  // Combined catalog (Online/Server + Scanned Offline + Remote synced)
  const allTracks = useMemo(() => {
    const base = [...tracks, ...offlineTracks];
    const ids = new Set(base.map((t) => t.id));
    const extras = remoteTracks.filter((rt) => !ids.has(rt.id));
    return [...base, ...extras];
  }, [tracks, offlineTracks, remoteTracks]);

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

  // Load persisted offline tracks from IndexedDB on boot
  useEffect(() => {
    let active = true;
    loadOfflineTracksFromIdb().then(async (saved) => {
      if (!active || saved.length === 0) return;
      const rebound = await rebindNativeProxyTracks(saved);
      if (active && rebound.length > 0) {
        setOfflineTracks(rebound);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const offlineTracksRef = useRef<Track[]>([]);
  useEffect(() => {
    offlineTracksRef.current = offlineTracks;
  }, [offlineTracks]);

  // Revoke offline blob URLs ONLY when the app itself unmounts (never when batch-adding tracks)
  useEffect(() => {
    return () => {
      offlineTracksRef.current.forEach((t) => {
        if (t.localObjectUrl?.startsWith('blob:')) URL.revokeObjectURL(t.localObjectUrl);
        if (t.fallbackObjectUrl?.startsWith('blob:')) URL.revokeObjectURL(t.fallbackObjectUrl);
        if (t.coverUrl?.startsWith('blob:')) URL.revokeObjectURL(t.coverUrl);
      });
    };
  }, []);

  // Fetch initial track catalog
  const fetchTracks = useCallback(async () => {
    setLoadingTracks(true);
    setTracksError('');
    try {
      const res = await fetch(resolveApiUrl('/api/tracks'));
      const data = await readJsonResponse<{ tracks?: Track[]; b2Status?: B2ConfigStatus; error?: string }>(res);
      if (!res.ok) {
        throw new Error(data.error || 'Không thể tải danh sách nhạc.');
      }
      const list = Array.isArray(data.tracks) ? data.tracks : [];
      setTracks(list);
      if (data.b2Status) setB2Status(data.b2Status);
      if (list.length > 0) {
        setCurrentTrackId((prev) => (prev && list.some((t) => t.id === prev) ? prev : list[0].id));
      }
    } catch (err) {
      // Fallback to client-side Direct B2 cache if server is offline
      const directCreds = loadDirectB2Credentials();
      const cachedDirect = loadCachedDirectB2Tracks();
      if (cachedDirect.length > 0) {
        setTracks(cachedDirect);
        setCurrentTrackId((prev) => prev || cachedDirect[0].id);
      } else if (directCreds) {
        try {
          const synced = await directB2SyncTracks(directCreds);
          setTracks(synced.tracks);
          setB2Status(synced.b2Status);
          if (synced.tracks.length > 0) {
            setCurrentTrackId((prev) => prev || synced.tracks[0].id);
          }
        } catch {
          setTracksError(err instanceof Error ? err.message : 'Không thể kết nối máy chủ nhạc.');
        }
      } else {
        setTracksError(err instanceof Error ? err.message : 'Không thể kết nối máy chủ nhạc.');
      }
    } finally {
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

  // Library filter (Kho nhạc tab)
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

  const ensureAudioGraph = useCallback(() => {
    const audioEl = audioRef.current;
    if (!audioEl || useCorsFallback) return;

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

      audioCtxRef.current = ctx;
      sourceNodeRef.current = source;
      eqNodesRef.current = filters;
      analyserRef.current = analyser;
      setAnalyserState(analyser);
    }

    if (audioCtxRef.current.state === 'suspended') {
      audioCtxRef.current.resume().catch(() => {});
    }
  }, [eqPreset, useCorsFallback]);

  useEffect(() => {
    const gains = EQ_PRESETS[eqPreset].gains;
    eqNodesRef.current.forEach((node, idx) => {
      node.gain.value = gains[idx] ?? 0;
    });
  }, [eqPreset]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = volume;
      audioRef.current.muted = muted;
    }
    if (plainAudioRef.current) {
      plainAudioRef.current.volume = volume;
      plainAudioRef.current.muted = muted;
    }
  }, [volume, muted]);

  const getTrackAudioUrl = useCallback((track: Track): string => {
    if (track.remoteStreamUrl) return track.remoteStreamUrl;
    if (track.source === 'offline') {
      return track.localObjectUrl || track.fallbackObjectUrl || track.lanStreamUrl || '';
    }
    const cachedDirect = directBlobCacheRef.current.get(track.id);
    if (cachedDirect) return cachedDirect;
    return resolveApiUrl(`/api/tracks/${encodeURIComponent(track.id)}/stream`);
  }, []);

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

  const dlna = useDlnaCast();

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

  const playTrack = useCallback(
    (track: Track) => {
      setAudioError('');
      setTrackEnded(false);
      setUseCorsFallback(false);
      setCurrentTrackId(track.id);
      if (plainAudioRef.current) {
        plainAudioRef.current.pause();
        plainAudioRef.current.removeAttribute('src');
      }
      const audioEl = audioRef.current;
      if (!audioEl) return;

      ensureAudioGraph();
      const streamUrl = getTrackAudioUrl(track);
      if (audioEl.src !== streamUrl && !audioEl.src.endsWith(streamUrl)) {
        audioEl.src = streamUrl;
      }
      audioEl
        .play()
        .then(() => {
          setIsPlaying(true);
          if (sync.connected && !suppressingSyncBroadcastRef.current) {
            sync.broadcastCommand('play', {
              track,
              currentTime: 0,
              isPlaying: true,
            });
          }
        })
        .catch(() => {
          setIsPlaying(false);
        });
    },
    [ensureAudioGraph, getTrackAudioUrl, sync]
  );

  useEffect(() => {
    const activeEl = getActiveAudioEl();
    if (!activeEl || !currentTrack) return;
    const streamUrl = getTrackAudioUrl(currentTrack);
    if (
      streamUrl &&
      (!activeEl.src || (activeEl.src !== streamUrl && !activeEl.src.endsWith(streamUrl)))
    ) {
      activeEl.src = streamUrl;
      setCurrentTime(0);
      setDuration(currentTrack.duration || 0);
    }
  }, [currentTrack, getActiveAudioEl, getTrackAudioUrl]);

  const togglePlayPause = useCallback(() => {
    const audioEl = getActiveAudioEl();
    if (!audioEl || !currentTrack) return;
    setAudioError('');
    if (!useCorsFallback) ensureAudioGraph();

    if (audioEl.paused) {
      setTrackEnded(false);
      const streamUrl = getTrackAudioUrl(currentTrack);
      if (streamUrl && audioEl.src !== streamUrl && !audioEl.src.endsWith(streamUrl)) {
        audioEl.src = streamUrl;
      }
      audioEl
        .play()
        .then(() => {
          setIsPlaying(true);
          if (sync.connected && !suppressingSyncBroadcastRef.current) {
            sync.broadcastCommand('play', {
              track: currentTrack,
              currentTime: audioEl.currentTime,
              isPlaying: true,
            });
          }
        })
        .catch(() => {
          setAudioError('Trình duyệt chặn phát tự động hoặc luồng âm thanh gặp sự cố.');
          setIsPlaying(false);
        });
    } else {
      audioEl.pause();
      setIsPlaying(false);
      if (sync.connected && !suppressingSyncBroadcastRef.current) {
        sync.broadcastCommand('pause', {
          track: currentTrack,
          currentTime: audioEl.currentTime,
          isPlaying: false,
        });
      }
    }
  }, [currentTrack, ensureAudioGraph, getActiveAudioEl, getTrackAudioUrl, sync, useCorsFallback]);

  const handleNext = useCallback(() => {
    if (allTracks.length === 0) return;
    setTrackEnded(false);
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
    setTrackEnded(false);
    const audioEl = getActiveAudioEl();
    if (audioEl && audioEl.currentTime > 3) {
      audioEl.currentTime = 0;
      return;
    }
    const idx = allTracks.findIndex((t) => t.id === currentTrack?.id);
    const prevIdx = idx <= 0 ? allTracks.length - 1 : idx - 1;
    playTrack(allTracks[prevIdx]);
  }, [allTracks, currentTrack, getActiveAudioEl, playTrack]);

  const handleSeek = useCallback(
    (timeSec: number) => {
      const audioEl = getActiveAudioEl();
      if (!audioEl) return;
      if (duration > 0 && timeSec < duration - 0.35) {
        setTrackEnded(false);
      }
      audioEl.currentTime = timeSec;
      setCurrentTime(timeSec);
      if (sync.connected && !suppressingSyncBroadcastRef.current) {
        sync.broadcastCommand('seek', {
          track: currentTrack,
          currentTime: timeSec,
          isPlaying: !audioEl.paused,
        });
      }
    },
    [currentTrack, duration, getActiveAudioEl, sync]
  );

  // Automatic playback error diagnosis & recovery (CORS fallback, B2 cap JSON error, Direct B2, LAN->WebRTC->WS-tunnel fallback)
  const diagnoseAndHandleAudioFailure = useCallback(
    async (failedEl: HTMLAudioElement, isPlainElement: boolean) => {
      setIsPlaying(false);
      if (!currentTrack) return;

      // 1. Offline track streamed from Host over LAN HTTP failed -> fallback to WebRTC / WS tunnel
      if (
        currentTrack.source === 'offline' &&
        currentTrack.hostClientId &&
        currentTrack.remoteStreamUrl &&
        !currentTrack.remoteStreamUrl.startsWith('blob:')
      ) {
        try {
          const fallbackUrl = await p2p.requestOfflineTrackFromPeer(
            currentTrack,
            currentTrack.hostClientId,
            true
          );
          setRemoteTracks((prev) =>
            prev.map((t) => (t.id === currentTrack.id ? { ...t, remoteStreamUrl: fallbackUrl } : t))
          );
          failedEl.src = fallbackUrl;
          await failedEl.play();
          setAudioError('');
          setIsPlaying(true);
          return;
        } catch (err) {
          setAudioError(
            err instanceof Error
              ? err.message
              : 'Không thể giải mã hoặc nhận tệp nhạc offline qua Wi-Fi.'
          );
          return;
        }
      }

      // 1b. Local offline track recovery: try fallbackObjectUrl, lanStreamUrl, fresh IDB blob, or plain <audio>
      if (currentTrack.source === 'offline') {
        const candidates: string[] = [];
        if (currentTrack.fallbackObjectUrl) candidates.push(currentTrack.fallbackObjectUrl);
        if (currentTrack.lanStreamUrl) candidates.push(currentTrack.lanStreamUrl);
        for (const candidateUrl of candidates) {
          if (failedEl.src === candidateUrl) continue;
          try {
            failedEl.src = candidateUrl;
            await failedEl.play();
            setAudioError('');
            setIsPlaying(true);
            return;
          } catch {
            // Try next candidate
          }
        }

        // Rehydrate fresh blob URL from IndexedDB if blob/local proxy URL failed
        try {
          const blob = await getOfflineTrackBlob(currentTrack);
          if (blob) {
            const freshUrl = URL.createObjectURL(blob);
            setOfflineTracks((prev) =>
              prev.map((t) =>
                t.id === currentTrack.id ? { ...t, localObjectUrl: freshUrl } : t
              )
            );
            const targetEl = !isPlainElement && plainAudioRef.current ? plainAudioRef.current : failedEl;
            if (!isPlainElement && plainAudioRef.current) {
              setUseCorsFallback(true);
            }
            targetEl.src = freshUrl;
            targetEl.volume = volume;
            targetEl.muted = muted;
            await targetEl.play();
            setAudioError('');
            setIsPlaying(true);
            return;
          }
        } catch {
          // Continue to plain audio fallback
        }

        if (!isPlainElement && plainAudioRef.current) {
          const streamUrl = getTrackAudioUrl(currentTrack);
          if (streamUrl) {
            try {
              setUseCorsFallback(true);
              plainAudioRef.current.src = streamUrl;
              plainAudioRef.current.volume = volume;
              plainAudioRef.current.muted = muted;
              await plainAudioRef.current.play();
              setAudioError('');
              setIsPlaying(true);
              return;
            } catch {
              // Fall through to offline error message
            }
          }
        }

        const offlineCode = failedEl.error?.code;
        setAudioError(
          `Không thể phát tệp nhạc offline "${currentTrack.fileName || currentTrack.title}"${offlineCode ? ` (code=${offlineCode})` : ''}. Hãy thử bấm "Quét thư mục Download" lại.`
        );
        return;
      }

      // 2. Online B2 / server stream: try Direct B2 blob fallback if configured
      if (currentTrack.source === 'b2') {
        const directCreds = loadDirectB2Credentials();
        if (directCreds && !directBlobCacheRef.current.has(currentTrack.id)) {
          try {
            const blobUrl = await directB2FetchAudioBlobUrl(directCreds, currentTrack);
            directBlobCacheRef.current.set(currentTrack.id, blobUrl);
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

      // 3. CORS-free plain <audio> fallback when crossOrigin="anonymous" blocks playback
      if (!isPlainElement && plainAudioRef.current) {
        try {
          const streamUrl = getTrackAudioUrl(currentTrack);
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
              setAudioError(
                errData.error ||
                  `Không thể phát bài hát này (mã HTTP ${errProbe.status}). Hãy kiểm tra Backblaze B2.`
              );
              return;
            }
          }
          setUseCorsFallback(true);
          plainAudioRef.current.src = streamUrl;
          plainAudioRef.current.volume = volume;
          plainAudioRef.current.muted = muted;
          await plainAudioRef.current.play();
          setAudioError('');
          setIsPlaying(true);
          return;
        } catch {
          // continue to error display
        }
      }

      const code = failedEl.error?.code;
      setAudioError(
        `Không thể phát bài hát này${code ? ` (code=${code})` : ''}. Hãy kiểm tra lại kết nối Backblaze B2 hoặc tệp âm thanh.`
      );
    },
    [currentTrack, getTrackAudioUrl, muted, p2p, volume]
  );

  const toggleFavorite = (trackId: string) => {
    setFavorites((prev) =>
      prev.includes(trackId) ? prev.filter((id) => id !== trackId) : [...prev, trackId]
    );
  };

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

  const handleScanDownloadsFolder = async () => {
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
  };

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

  const handleClearOffline = () => {
    offlineTracks.forEach((t) => {
      if (t.localObjectUrl?.startsWith('blob:')) URL.revokeObjectURL(t.localObjectUrl);
      if (t.fallbackObjectUrl?.startsWith('blob:')) URL.revokeObjectURL(t.fallbackObjectUrl);
      if (t.coverUrl?.startsWith('blob:')) URL.revokeObjectURL(t.coverUrl);
    });
    setOfflineTracks([]);
    setOfflineScanStats(null);
    clearOfflineIdb().catch(() => {});
    setOfflineMessage('Đã xóa danh sách nhạc Offline tạm thời.');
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

  const handleTracksUpdated = (nextTracks: Track[], nextB2?: B2ConfigStatus) => {
    setTracks(nextTracks);
    if (nextB2) setB2Status(nextB2);
    if (nextTracks.length > 0 && !nextTracks.some((t) => t.id === currentTrackId)) {
      setCurrentTrackId(nextTracks[0].id);
    }
  };

  const onlineUsedBytes = useMemo(() => {
    if (b2Status.storage) return b2Status.storage.usedBytes;
    return tracks
      .filter((t) => t.source === 'b2')
      .reduce((sum, t) => sum + (Number(t.fileSize) || 0), 0);
  }, [b2Status.storage, tracks]);

  const onlineQuotaBytes = b2Status.storage?.quotaBytes || 10 * 1024 * 1024 * 1024;
  const onlineRemainingBytes = Math.max(0, onlineQuotaBytes - onlineUsedBytes);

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

      {/* Primary HTML5 Audio Element (with WebAudio Spectrum/EQ) */}
      <audio
        ref={audioRef}
        crossOrigin="anonymous"
        preload="metadata"
        onTimeUpdate={(e) => {
          if (!useCorsFallback) setCurrentTime(e.currentTarget.currentTime);
        }}
        onLoadedMetadata={(e) => {
          if (!useCorsFallback) {
            const d = e.currentTarget.duration;
            if (Number.isFinite(d) && d > 0) setDuration(d);
          }
        }}
        onEnded={() => {
          if (useCorsFallback) return;
          if (repeatMode === 'one' && audioRef.current) {
            audioRef.current.currentTime = 0;
            audioRef.current.play().catch(() => {});
            return;
          }
          if (repeatMode === 'off') {
            const idx = allTracks.findIndex((t) => t.id === currentTrack?.id);
            if (idx === allTracks.length - 1 && !shuffle) {
              setTrackEnded(true);
              setIsPlaying(false);
              return;
            }
          }
          setTrackEnded(true);
          handleNext();
        }}
        onError={(e) => {
          if (!useCorsFallback) {
            diagnoseAndHandleAudioFailure(e.currentTarget, false);
          }
        }}
      />

      {/* CORS-free Fallback Audio Element */}
      <audio
        ref={plainAudioRef}
        preload="metadata"
        onTimeUpdate={(e) => {
          if (useCorsFallback) setCurrentTime(e.currentTarget.currentTime);
        }}
        onLoadedMetadata={(e) => {
          if (useCorsFallback) {
            const d = e.currentTarget.duration;
            if (Number.isFinite(d) && d > 0) setDuration(d);
          }
        }}
        onEnded={() => {
          if (!useCorsFallback) return;
          if (repeatMode === 'one' && plainAudioRef.current) {
            plainAudioRef.current.currentTime = 0;
            plainAudioRef.current.play().catch(() => {});
            return;
          }
          if (repeatMode === 'off') {
            const idx = allTracks.findIndex((t) => t.id === currentTrack?.id);
            if (idx === allTracks.length - 1 && !shuffle) {
              setTrackEnded(true);
              setIsPlaying(false);
              return;
            }
          }
          setTrackEnded(true);
          handleNext();
        }}
        onError={(e) => {
          if (useCorsFallback) {
            diagnoseAndHandleAudioFailure(e.currentTarget, true);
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
      <div className="relative z-10 min-h-screen flex flex-col">
        {/* Centered Top Bar */}
        <header
          style={surfaceStyle}
          className="sticky top-0 z-30 border-b border-slate-200/80 backdrop-blur-md"
        >
          <div className="max-w-[1320px] mx-auto px-4 sm:px-6 h-16 grid grid-cols-[auto_1fr] sm:grid-cols-[1fr_auto_1fr] items-center gap-4">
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
                onClick={() => {
                  setSettingsOpen(false);
                  setActiveTab('player');
                }}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-all whitespace-nowrap shrink-0 ${
                  activeTab === 'player' && !settingsOpen
                    ? 'bg-white text-sky-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <AudioLines className="w-3.5 h-3.5" />
                <span>Phát nhạc</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setSettingsOpen(false);
                  setActiveTab('library');
                }}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-all whitespace-nowrap shrink-0 ${
                  activeTab === 'library' && !settingsOpen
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
                  activeTab === 'offline' && !settingsOpen
                    ? 'bg-white text-sky-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <HardDrive className="w-3.5 h-3.5" />
                <span>Nhạc offline</span>
              </button>
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-all whitespace-nowrap shrink-0 ${
                  settingsOpen || activeTab === 'admin'
                    ? 'bg-white text-sky-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Settings className="w-3.5 h-3.5" />
                <span>Cài đặt</span>
              </button>
            </nav>

            {/* Right Cast / Multi-device Sync Quick Button */}
            <div className="justify-self-end flex items-center gap-2">
              <button
                type="button"
                onClick={() => setCastModalOpen(true)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl border transition-colors whitespace-nowrap shrink-0 ${
                  sync.connected || dlna.activeDevice
                    ? 'border-sky-600 bg-sky-50 text-sky-700'
                    : 'border-slate-200 bg-white/90 text-slate-700 hover:bg-slate-50'
                }`}
                title="Phát DLNA hoặc đồng bộ nhiều thiết bị"
              >
                {sync.connected ? (
                  <>
                    <Users className="w-3.5 h-3.5 text-sky-600" />
                    <span>Phòng {sync.roomCode} ({sync.peers.length})</span>
                  </>
                ) : (
                  <>
                    <Cast className="w-3.5 h-3.5 text-sky-600" />
                    <span className="hidden xs:inline">Cast / Nhiều máy</span>
                  </>
                )}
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
                className="lg:col-span-7 rounded-2xl border border-slate-200/80 p-4 sm:p-7 flex flex-col justify-between gap-5 shadow-xs"
              >
                {/* Top Visualizer Toolbar */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-100/90 max-w-full">
                    {(
                      [
                        { id: 'bars', label: 'Sóng cột' },
                        { id: 'wave', label: 'Sóng lượn' },
                        { id: 'disc', label: 'Đĩa xoay' },
                        { id: 'cover', label: 'Ảnh bìa' },
                      ] as const
                    ).map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setVisualizerMode(item.id)}
                        className={`px-2.5 sm:px-3 py-1.5 text-[11px] sm:text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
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

                {/* Real-time TTPod Spectrum / Waveform Canvas */}
                <div className="rounded-2xl border border-slate-100 bg-slate-50/40 px-2 py-2">
                  <TTPodVisualizer
                    analyser={analyserState}
                    isPlaying={isPlaying}
                    mode={visualizerMode}
                    track={currentTrack}
                    appearance={appearance}
                    trackTitle={currentTrack?.title || 'TNhac'}
                    audioBadge={
                      currentTrack
                        ? {
                            isHiRes: isHiResAudio(currentTrack),
                            isLossless: isLosslessAudio(currentTrack),
                            format: currentTrack.format,
                            specText: formatBitAndKhz(currentTrack) || undefined,
                          }
                        : null
                    }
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

                {audioError && <p className="text-xs text-red-600 font-medium">{audioError}</p>}

                {/* Seekbar + Centered Track Info + Single-Row 7 Transport Controls */}
                <div className="space-y-4 pt-2 border-t border-slate-100">
                  <div className="flex items-end gap-3">
                    <span className="text-xs font-mono text-slate-500 w-11 text-right pb-0.5">
                      {formatTime(currentTime)}
                    </span>
                    <MarioSeekbar
                      currentTime={currentTime}
                      duration={duration}
                      isPlaying={isPlaying}
                      isEnded={trackEnded}
                      hasTrack={Boolean(currentTrack)}
                      onSeek={handleSeek}
                    />
                    <span className="text-xs font-mono text-slate-500 w-11 pb-0.5">
                      {formatTime(duration)}
                    </span>
                  </div>

                  {/* Centered Track Title & Artist Marquee + Metadata */}
                  {currentTrack ? (
                    <div className="text-center space-y-1 px-2 min-w-0">
                      <MarqueeText
                        text={currentTrack.title}
                        center
                        className="text-xl sm:text-2xl font-bold text-slate-900"
                      />
                      {(() => {
                        const sourceLabel =
                          currentTrack.source === 'b2'
                            ? 'Backblaze B2'
                            : currentTrack.source === 'offline'
                              ? 'Nhạc trên máy'
                              : 'Máy chủ';
                        const hasKnownArtist =
                          Boolean(currentTrack.artist) &&
                          !/^(nghệ sĩ chưa rõ|không rõ|unknown|thư mục download|tệp trên máy)$/i.test(
                            currentTrack.artist.trim()
                          ) &&
                          currentTrack.artist.trim().toLowerCase() !==
                            currentTrack.title.trim().toLowerCase();
                        return (
                          <div className="space-y-0.5 min-w-0">
                            {hasKnownArtist && (
                              <MarqueeText
                                text={currentTrack.artist}
                                center
                                className="text-xs sm:text-sm font-medium text-slate-600"
                              />
                            )}
                            <p className="text-xs text-slate-500 truncate">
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
                    <div className="py-2 text-center text-sm text-slate-500">
                      Chưa có bài hát nào trong thư viện.
                    </div>
                  )}

                  {/* Centered 7-Button Single Transport Row */}
                  <div className="relative flex items-center justify-center gap-1 sm:gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => setShuffle((v) => !v)}
                      aria-label="Phát ngẫu nhiên"
                      className={`w-8 h-8 sm:w-10 sm:h-10 shrink-0 rounded-xl flex items-center justify-center transition-colors ${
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
                      className={`w-8 h-8 sm:w-10 sm:h-10 shrink-0 rounded-xl flex items-center justify-center transition-colors ${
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

                    <button
                      type="button"
                      onClick={handlePrev}
                      aria-label="Bài trước"
                      className="w-8 h-8 sm:w-10 sm:h-10 shrink-0 rounded-xl flex items-center justify-center text-slate-700 hover:bg-slate-100 transition-colors"
                    >
                      <SkipBack className="w-5 h-5" />
                    </button>

                    <button
                      type="button"
                      onClick={togglePlayPause}
                      aria-label={isPlaying ? 'Tạm dừng' : 'Phát nhạc'}
                      disabled={!currentTrack}
                      className="w-12 h-12 sm:w-14 sm:h-14 shrink-0 aspect-square rounded-full bg-sky-600 text-white hover:bg-sky-700 disabled:opacity-50 flex items-center justify-center shadow-sm transition-transform active:scale-95 mx-0.5 sm:mx-1"
                    >
                      {isPlaying ? (
                        <Pause className="w-5 h-5 sm:w-6 sm:h-6" />
                      ) : (
                        <Play className="w-5 h-5 sm:w-6 sm:h-6 ml-0.5" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={handleNext}
                      aria-label="Bài tiếp theo"
                      className="w-8 h-8 sm:w-10 sm:h-10 shrink-0 rounded-xl flex items-center justify-center text-slate-700 hover:bg-slate-100 transition-colors"
                    >
                      <SkipForward className="w-5 h-5" />
                    </button>

                    <div className="relative shrink-0">
                      <button
                        type="button"
                        onClick={() => setShowVolumePopover((v) => !v)}
                        aria-label={muted ? 'Bật âm thanh' : 'Âm lượng'}
                        className={`w-8 h-8 sm:w-10 sm:h-10 shrink-0 rounded-xl flex items-center justify-center transition-colors ${
                          showVolumePopover || muted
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

                      {showVolumePopover && (
                        <div className="absolute bottom-full right-0 mb-2 z-20 flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 shadow-md">
                          <button
                            type="button"
                            onClick={() => setMuted((m) => !m)}
                            aria-label={muted ? 'Bật tiếng' : 'Tắt tiếng'}
                            className="text-slate-500 hover:text-sky-700"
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
                            onChange={(e) => {
                              setMuted(false);
                              setVolume(Number(e.target.value));
                            }}
                            className="w-24 ttpod-range"
                          />
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      disabled={!currentTrack}
                      onClick={() => {
                        if (currentTrack) toggleFavorite(currentTrack.id);
                      }}
                      aria-label={
                        currentTrack && favorites.includes(currentTrack.id)
                          ? 'Bỏ yêu thích'
                          : 'Thêm vào yêu thích'
                      }
                      className={`w-8 h-8 sm:w-10 sm:h-10 shrink-0 rounded-xl flex items-center justify-center transition-colors disabled:opacity-40 ${
                        currentTrack && favorites.includes(currentTrack.id)
                          ? 'text-rose-600 bg-rose-50'
                          : 'text-slate-500 hover:text-rose-600 hover:bg-slate-100'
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
                      <span className="text-xs font-mono text-slate-500">
                        {filteredQueueTracks.length} bài hát
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          if (queueFilter === 'offline') {
                            handleScanDownloadsFolder();
                          } else {
                            fetchTracks();
                          }
                        }}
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
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Tìm tên bài hát, ca sĩ, album..."
                      className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-slate-200 bg-white/90 text-slate-900 focus:outline-none focus:border-sky-600"
                    />
                  </div>

                  {/* Format Filter Strip directly under search */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(queueFilter === 'offline' ? OFFLINE_FORMAT_FILTER_OPTIONS : FORMAT_FILTER_OPTIONS).map((fmt) => (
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
                                    Math.round(
                                      (offlineScanStats.scanned / offlineScanStats.total) * 100
                                    )
                                  )
                                : 35
                            }%`,
                          }}
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Queue List */}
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
                        onClick={fetchTracks}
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
                      const bitKhz = formatBitAndKhz(track);
                      return (
                        <div
                          key={track.id}
                          className={`px-5 py-3 flex items-center gap-3 transition-colors ${
                            isActive ? 'bg-sky-50/80' : 'hover:bg-slate-50/80'
                          }`}
                        >
                          <span className="w-6 text-xs font-mono text-slate-400 text-right shrink-0">
                            {isActive && isPlaying ? '▶' : String(idx + 1).padStart(2, '0')}
                          </span>

                          <button
                            type="button"
                            onClick={() => playTrack(track)}
                            className="min-w-0 flex-1 overflow-hidden text-left space-y-0.5"
                          >
                            <MarqueeText
                              text={track.title}
                              className={`text-sm ${
                                isActive
                                  ? 'font-semibold text-sky-700'
                                  : 'font-medium text-slate-900'
                              }`}
                            />
                            <div className="flex items-center gap-1 min-w-0 text-xs text-slate-500">
                              <MarqueeText text={track.artist} className="min-w-0 shrink" />
                              <span className="font-mono shrink-0">· {track.format}</span>
                              {bitKhz && (
                                <span className="font-mono text-sky-700 shrink-0">
                                  · {bitKhz}
                                </span>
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
                    <h1 className="text-xl font-bold text-slate-900">Kho nhạc cá nhân</h1>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Nhạc Online: {tracks.length} bài · Nhạc Offline: {offlineTracks.length} bài
                      {b2Status.configured ? ` · Backblaze B2 (${b2Status.bucketName})` : ''}
                    </p>
                    <p className="text-xs font-mono text-sky-700 mt-1">
                      Lưu trữ Nhạc Online: Đã dùng {formatMbAndGb(onlineUsedBytes)} / {formatGb(onlineQuotaBytes)} · Còn trống {formatGb(onlineRemainingBytes)}
                    </p>
                  </div>

                  {/* Online / Offline Tabs */}
                  <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100/90 border border-slate-200/60">
                    <button
                      type="button"
                      onClick={() => setLibrarySourceTab('all')}
                      className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                        librarySourceTab === 'all'
                          ? 'bg-white text-sky-700 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Tất cả ({allTracks.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setLibrarySourceTab('online')}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                        librarySourceTab === 'online'
                          ? 'bg-white text-sky-700 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <Cloud className="w-3.5 h-3.5" />
                      <span>Online ({tracks.length})</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setLibrarySourceTab('offline')}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                        librarySourceTab === 'offline'
                          ? 'bg-white text-sky-700 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <HardDrive className="w-3.5 h-3.5" />
                      <span>Offline ({offlineTracks.length})</span>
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
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Tìm kiếm bài hát, ca sĩ, album..."
                      className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-slate-200 bg-white text-slate-900 focus:outline-none focus:border-sky-600"
                    />
                  </div>

                  {/* Format Filter Strip directly under search */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs text-slate-400 mr-1">Định dạng:</span>
                    {(librarySourceTab === 'offline' ? OFFLINE_FORMAT_FILTER_OPTIONS : FORMAT_FILTER_OPTIONS).map((fmt) => (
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

                {/* Offline Scanner Bar (visible in Offline tab or when scanning) */}
                {(librarySourceTab === 'offline' || offlineTracks.length > 0) && (
                  <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="space-y-0.5">
                        <p className="text-sm font-semibold text-slate-900">
                          Quét nhạc Offline trên máy & thư mục Download
                        </p>
                        <p className="text-xs text-slate-500">
                          {offlineMessage ||
                            'Quét nhanh thư mục Download để phát trực tiếp không cần tải lên mạng.'}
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
                          <span>
                            {scanningOffline ? 'Đang quét nhanh...' : 'Quét thư mục Download'}
                          </span>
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
                            Hi-Res: {offlineScanStats.hiResCount} · Lossless:{' '}
                            {offlineScanStats.losslessCount}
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
                                      Math.round(
                                        (offlineScanStats.scanned / offlineScanStats.total) * 100
                                      )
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
                      ? 'Chưa có bài hát Offline nào. Bấm "Quét thư mục Download" ở trên để quét nhạc trên máy.'
                      : 'Không có bài hát nào khớp với bộ lọc hiện tại.'}
                  </p>
                </div>
              ) : (
                <>
                  {/* Mobile 2-line list */}
                  <div className="sm:hidden divide-y divide-slate-100">
                    {filteredLibraryTracks.map((track, idx) => {
                      const isActive = currentTrack?.id === track.id;
                      const bitKhz = formatBitAndKhz(track);
                      return (
                        <button
                          key={track.id}
                          type="button"
                          onClick={() => {
                            playTrack(track);
                            setActiveTab('player');
                          }}
                          className={`w-full px-4 py-3 flex items-center gap-3 text-left transition-colors ${
                            isActive ? 'bg-sky-50/70' : 'hover:bg-slate-50/80'
                          }`}
                        >
                          <span className="w-6 text-xs font-mono text-slate-400 text-right shrink-0">
                            {String(idx + 1).padStart(2, '0')}
                          </span>
                          <div className="w-9 h-9 rounded-lg overflow-hidden border border-slate-200 shrink-0 bg-white">
                            <TrackCoverImage
                              track={track}
                              appearance={appearance}
                              alt={track.title}
                              className="w-full h-full object-cover"
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p
                              className={`text-sm truncate ${
                                isActive
                                  ? 'text-sky-700 font-semibold'
                                  : 'text-slate-900 font-medium'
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
                  </div>

                  {/* Desktop Table */}
                  <div className="hidden sm:block overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-100 text-xs font-semibold text-slate-500">
                          <th className="py-3 pl-6 pr-3 w-12">#</th>
                          <th className="py-3 px-3">Bài hát</th>
                          <th className="py-3 px-3">Ca sĩ</th>
                          <th className="py-3 px-3 hidden md:table-cell">Album</th>
                          <th className="py-3 px-3 hidden sm:table-cell">Nguồn</th>
                          <th className="py-3 px-3 text-right">Định dạng</th>
                          <th className="py-3 pl-3 pr-6 text-right">Dung lượng</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-sm">
                        {filteredLibraryTracks.map((track, idx) => {
                          const isActive = currentTrack?.id === track.id;
                          return (
                            <tr
                              key={track.id}
                              onClick={() => {
                                playTrack(track);
                                setActiveTab('player');
                              }}
                              className={`cursor-pointer transition-colors ${
                                isActive ? 'bg-sky-50/70' : 'hover:bg-slate-50/80'
                              }`}
                            >
                              <td className="py-3 pl-6 pr-3 font-mono text-xs text-slate-400">
                                {String(idx + 1).padStart(2, '0')}
                              </td>
                              <td className="py-3 px-3 font-medium text-slate-900">
                                <div className="flex items-center gap-3">
                                  <div className="w-9 h-9 rounded-lg overflow-hidden border border-slate-200 shrink-0 bg-white">
                                    <TrackCoverImage
                                      track={track}
                                      appearance={appearance}
                                      alt={track.title}
                                      className="w-full h-full object-cover"
                                    />
                                  </div>
                                  <span className={isActive ? 'text-sky-700 font-semibold' : ''}>
                                    {track.title}
                                  </span>
                                </div>
                              </td>
                              <td className="py-3 px-3 text-slate-600">{track.artist}</td>
                              <td className="py-3 px-3 text-slate-500 hidden md:table-cell">
                                {track.album}
                              </td>
                              <td className="py-3 px-3 text-xs text-slate-500 hidden sm:table-cell">
                                {track.source === 'b2'
                                  ? 'Online · Backblaze B2'
                                  : track.source === 'offline'
                                    ? 'Offline · Trên máy'
                                    : 'Online · Máy chủ'}
                              </td>
                              <td className="py-3 px-3 text-right font-mono text-xs text-slate-500">
                                {(() => {
                                  const bitKhz = formatBitAndKhz(track);
                                  return (
                                    <>
                                      {track.format}
                                      {bitKhz ? ` · ${bitKhz}` : ''}
                                    </>
                                  );
                                })()}
                              </td>
                              <td className="py-3 pl-3 pr-6 text-right font-mono text-xs text-slate-500">
                                {formatFileSize(track.fileSize)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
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
                        `${offlineTracks.length} bài hát · Quét trực tiếp thư mục Download hoặc tệp nhạc trên thiết bị`}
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
                      <span>{scanningOffline ? 'Đang quét nhanh...' : 'Quét thư mục Download'}</span>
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

                {/* Visual Live Scan Progress & Format Breakdown */}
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
                              Math.round(
                                (offlineScanStats.scanned / offlineScanStats.total) * 100
                              )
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
                                    Math.round(
                                      (offlineScanStats.scanned / offlineScanStats.total) * 100
                                    )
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
                        <p className="text-xs font-bold font-mono text-blue-900">
                          {offlineTracks.filter((t) => isHiResAudio(t)).length}
                        </p>
                      </div>
                      <div className="rounded-lg bg-white/85 border border-sky-100 px-2 py-1.5">
                        <p className="text-[10px] text-sky-700">Hi-Fi / Lossless</p>
                        <p className="text-xs font-bold font-mono text-sky-800">
                          {offlineTracks.filter((t) => isHiFiTrack(t)).length}
                        </p>
                      </div>
                    </div>
                  </div>
                )}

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
                    {OFFLINE_FORMAT_FILTER_OPTIONS.map((fmt) => (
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

              {offlineTracks.filter((t) => {
                const q = searchQuery.trim().toLowerCase();
                if (!matchesFormatFilter(t, formatFilter)) return false;
                if (!q) return true;
                return (
                  t.title.toLowerCase().includes(q) ||
                  t.artist.toLowerCase().includes(q) ||
                  t.album.toLowerCase().includes(q)
                );
              }).length === 0 ? (
                <div className="p-12 text-center space-y-3">
                  <HardDrive className="w-8 h-8 text-slate-300 mx-auto" />
                  <p className="text-sm text-slate-500">
                    {offlineTracks.length === 0
                      ? 'Chưa có bài hát Offline nào. Bấm "Quét thư mục Download" hoặc "Chọn tệp nhạc" ở trên để nghe nhạc có sẵn trên máy.'
                      : 'Không có bài hát Offline nào khớp với bộ lọc hiện tại.'}
                  </p>
                </div>
              ) : (
                <>
                  {/* Mobile 2-line list */}
                  <div className="sm:hidden divide-y divide-slate-100">
                    {offlineTracks
                      .filter((t) => {
                        const q = searchQuery.trim().toLowerCase();
                        if (!matchesFormatFilter(t, formatFilter)) return false;
                        if (!q) return true;
                        return (
                          t.title.toLowerCase().includes(q) ||
                          t.artist.toLowerCase().includes(q) ||
                          t.album.toLowerCase().includes(q)
                        );
                      })
                      .map((track, idx) => {
                        const isActive = currentTrack?.id === track.id;
                        const bitKhz = formatBitAndKhz(track);
                        return (
                          <button
                            key={track.id}
                            type="button"
                            onClick={() => {
                              playTrack(track);
                              setActiveTab('player');
                            }}
                            className={`w-full px-4 py-3 flex items-center gap-3 text-left transition-colors ${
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
                              <span className="pointer-events-none absolute inset-0 flex items-center justify-center bg-slate-900/35 backdrop-blur-[1px] px-0.5 text-[9px] font-mono font-bold tracking-tight text-white/90 uppercase leading-none">
                                {track.format}
                              </span>
                            </div>
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <MarqueeText
                                text={track.title}
                                className={`text-sm ${
                                  isActive
                                    ? 'text-sky-700 font-semibold'
                                    : 'text-slate-900 font-medium'
                                }`}
                              />
                              <div className="flex items-center gap-1.5 min-w-0 text-xs text-slate-500">
                                <MarqueeText text={track.artist} className="min-w-0 shrink" />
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
                  </div>

                  {/* Desktop Table */}
                  <div className="hidden sm:block overflow-x-auto">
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
                        {offlineTracks
                          .filter((t) => {
                            const q = searchQuery.trim().toLowerCase();
                            if (!matchesFormatFilter(t, formatFilter)) return false;
                            if (!q) return true;
                            return (
                              t.title.toLowerCase().includes(q) ||
                              t.artist.toLowerCase().includes(q) ||
                              t.album.toLowerCase().includes(q)
                            );
                          })
                          .map((track, idx) => {
                            const isActive = currentTrack?.id === track.id;
                            return (
                              <tr
                                key={track.id}
                                onClick={() => {
                                  playTrack(track);
                                  setActiveTab('player');
                                }}
                                className={`cursor-pointer transition-colors ${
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
                                      <span className="pointer-events-none absolute inset-0 flex items-center justify-center bg-slate-900/35 backdrop-blur-[1px] px-0.5 text-[9px] font-mono font-bold tracking-tight text-white/90 uppercase leading-none">
                                        {track.format}
                                      </span>
                                    </div>
                                    <MarqueeText
                                      text={track.title}
                                      className={`max-w-[240px] lg:max-w-[320px] ${
                                        isActive ? 'text-sky-700 font-semibold' : ''
                                      }`}
                                    />
                                  </div>
                                </td>
                                <td className="py-3 px-3 text-slate-600">
                                  <MarqueeText
                                    text={track.artist}
                                    className="max-w-[160px] lg:max-w-[220px]"
                                  />
                                </td>
                                <td className="py-3 px-3 text-slate-500 hidden md:table-cell">
                                  {track.album}
                                </td>
                                <td className="py-3 px-3 text-right font-mono text-xs text-slate-500">
                                  {(() => {
                                    const bitKhz = formatBitAndKhz(track);
                                    return (
                                      <>
                                        {track.format}
                                        {bitKhz ? ` · ${bitKhz}` : ''}
                                      </>
                                    );
                                  })()}
                                </td>
                                <td className="py-3 pl-3 pr-6 text-right font-mono text-xs text-slate-500">
                                  {formatFileSize(track.fileSize)}
                                </td>
                              </tr>
                            );
                          })}
                      </tbody>
                    </table>
                  </div>
                </>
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
              onServerUrlUpdated={fetchTracks}
            />
          )}
        </main>

        {/* Muted bottom footer text */}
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
                <div className="w-10 h-10 rounded-lg overflow-hidden border border-slate-200 shrink-0 bg-white">
                  <TrackCoverImage
                    track={currentTrack}
                    appearance={appearance}
                    alt={currentTrack.title}
                    className="w-full h-full object-cover"
                  />
                </div>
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
                  aria-label={isPlaying ? 'Tạm dừng' : 'Phát nhạc'}
                  className="w-9 h-9 shrink-0 aspect-square rounded-full bg-sky-600 text-white hover:bg-sky-700 flex items-center justify-center"
                >
                  {isPlaying ? (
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
          className="sm:hidden fixed bottom-0 inset-x-0 z-40 h-14 border-t border-slate-200/80 grid grid-cols-4"
        >
          <button
            type="button"
            onClick={() => {
              setSettingsOpen(false);
              setActiveTab('player');
            }}
            className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
              activeTab === 'player' && !settingsOpen ? 'text-sky-700 font-semibold' : 'text-slate-500'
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
              activeTab === 'library' && !settingsOpen ? 'text-sky-700 font-semibold' : 'text-slate-500'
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
              activeTab === 'offline' && !settingsOpen ? 'text-sky-700 font-semibold' : 'text-slate-500'
            }`}
          >
            <HardDrive className="w-4 h-4" />
            <span>Nhạc offline</span>
          </button>
          <button
            type="button"
            onClick={() => setSettingsOpen((prev) => !prev)}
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
      />

      {/* DLNA/UPnP & Multi-device Wi-Fi Sync Modal */}
      <CastModal
        open={castModalOpen}
        onClose={() => setCastModalOpen(false)}
        currentTrack={currentTrack}
        dlnaDevices={dlna.devices}
        dlnaScanning={dlna.scanning}
        dlnaCasting={dlna.casting}
        dlnaActiveDevice={dlna.activeDevice}
        dlnaMessage={dlna.dlnaMessage}
        dlnaError={dlna.dlnaError}
        onScanDlna={dlna.scanDevices}
        onCastDlna={(dev) => {
          if (currentTrack) dlna.castTrack(dev, currentTrack);
        }}
        onControlDlna={dlna.controlPlayback}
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
    </div>
  );
}
