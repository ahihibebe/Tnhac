import { useCallback, useEffect, useRef, useState } from 'react';
import type { Track } from '../types/music';
import { isCapacitorNative, resolveApiUrl } from '../utils/api';
import {
  addNativeCastDevicesListener,
  addNativeCastListener,
  castToNativeChromecast,
  disconnectNativeCast,
  discoverNativeCastDevices,
  getNativeCastStatus,
  getNativeDiscoveredCastDevices,
  getNativeServerInfo,
  hasNativeOfflineScanner,
  nativeCastControl,
  openNativeCastChooserDialog,
  toLanProxyUrl,
  type NativeCastDevice,
  type NativeCastStatus,
} from '../utils/offlineScanner';

export type CastDeviceInfo = NativeCastDevice;

const AUTO_NEXT_STORAGE_KEY = 'tnhac_cast_autonext_v1';

interface WebCastWindow {
  __onGCastApiAvailable?: (isAvailable: boolean) => void;
  chrome?: {
    cast?: {
      media?: {
        DEFAULT_MEDIA_RECEIVER_APP_ID?: string;
        MediaInfo: new (contentId: string, contentType: string) => {
          metadata: unknown;
          streamType: string;
        };
        GenericMediaMetadata: new () => {
          title?: string;
          subtitle?: string;
          images?: Array<{ url: string }>;
        };
        LoadRequest: new (mediaInfo: unknown) => {
          autoplay: boolean;
          currentTime: number;
        };
        SeekRequest: new () => { currentTime: number };
        StreamType?: { BUFFERED: string };
      };
      Image?: new (url: string) => { url: string };
      AutoJoinPolicy?: { ORIGIN_SCOPED: string };
    };
  };
  cast?: {
    framework?: {
      CastContext: {
        getInstance: () => {
          setOptions: (opts: Record<string, unknown>) => void;
          requestSession: () => Promise<void>;
          getCurrentSession: () => WebCastSession | null;
          endCurrentSession: (stopCasting: boolean) => void;
        };
      };
    };
  };
}

interface WebCastSession {
  getCastDevice: () => { friendlyName?: string };
  loadMedia: (req: unknown) => Promise<void>;
  setVolume: (vol: number) => Promise<void>;
  getVolume: () => number;
  getMediaSession: () => {
    playerState?: string;
    idleReason?: string;
    play: (req: null, ok?: () => void, err?: (e: unknown) => void) => void;
    pause: (req: null, ok?: () => void, err?: (e: unknown) => void) => void;
    stop: (req: null, ok?: () => void, err?: (e: unknown) => void) => void;
    seek: (req: { currentTime: number }, ok?: () => void, err?: (e: unknown) => void) => void;
    addUpdateListener: (cb: (isAlive: boolean) => void) => void;
    removeUpdateListener: (cb: (isAlive: boolean) => void) => void;
  } | null;
}

function mimeFromFileName(fileName: string): string {
  const ext = fileName.split('.').pop()?.toLowerCase() || '';
  switch (ext) {
    case 'mp3':
      return 'audio/mpeg';
    case 'flac':
      return 'audio/flac';
    case 'wav':
      return 'audio/wav';
    case 'ogg':
    case 'opus':
      return 'audio/ogg';
    case 'm4a':
    case 'mp4':
      return 'audio/mp4';
    case 'aac':
      return 'audio/aac';
    case 'webm':
      return 'audio/webm';
    default:
      return 'audio/mpeg';
  }
}

function loadAutoNextPref(): boolean {
  try {
    const raw = localStorage.getItem(AUTO_NEXT_STORAGE_KEY);
    if (raw === '0' || raw === 'false') return false;
  } catch {
    // ignore
  }
  return true;
}

export function useChromecast(opts?: { onTrackEnded?: () => void }) {
  const [devices, setDevices] = useState<CastDeviceInfo[]>([]);
  const [scanning, setScanning] = useState(false);
  const [casting, setCasting] = useState(false);
  const [activeDevice, setActiveDevice] = useState<CastDeviceInfo | null>(null);
  const [castStatus, setCastStatus] = useState<NativeCastStatus>({
    isConnected: false,
    state: 'disconnected',
    idleReason: 'none',
  });
  const [autoNext, setAutoNextState] = useState<boolean>(loadAutoNextPref);
  const [castMessage, setCastMessage] = useState('');
  const [castError, setCastError] = useState('');

  const onTrackEndedRef = useRef(opts?.onTrackEnded);
  onTrackEndedRef.current = opts?.onTrackEnded;
  const autoNextRef = useRef(autoNext);
  autoNextRef.current = autoNext;
  const isLoadingNextRef = useRef(false);
  const lastFinishedSeqRef = useRef<number>(-1);

  const setAutoNext = useCallback((next: boolean) => {
    setAutoNextState(next);
    try {
      localStorage.setItem(AUTO_NEXT_STORAGE_KEY, next ? '1' : '0');
    } catch {
      // ignore
    }
  }, []);

  // Listen to native Google Cast events (playback state + IDLE_REASON_FINISHED for auto-next)
  useEffect(() => {
    if (!isCapacitorNative() || !hasNativeOfflineScanner()) return;
    let disposed = false;
    let removeListener = () => {};

    void getNativeCastStatus().then((initial) => {
      if (disposed || !initial) return;
      setCastStatus(initial);
      if (initial.isConnected && initial.deviceName) {
        setActiveDevice((prev) =>
          prev || {
            id: initial.deviceId || initial.deviceName || 'chromecast',
            routeId: initial.deviceId || '',
            name: initial.deviceName || 'Chromecast',
            ip: initial.ip,
            isConnected: true,
          }
        );
      }
    });

    void addNativeCastListener((status) => {
      if (disposed) return;
      setCastStatus(status);

      if (!status.isConnected || status.state === 'disconnected') {
        setActiveDevice(null);
        return;
      }

      if (status.deviceName) {
        setActiveDevice((prev) =>
          prev
            ? { ...prev, isConnected: true }
            : {
                id: status.deviceId || status.deviceName || 'chromecast',
                routeId: status.deviceId || '',
                name: status.deviceName || 'Chromecast',
                ip: status.ip,
                isConnected: true,
              }
        );
      }

      if (status.state === 'playing' || status.state === 'buffering') {
        isLoadingNextRef.current = false;
      }

      if (
        status.state === 'idle' &&
        status.idleReason === 'finished' &&
        autoNextRef.current &&
        !isLoadingNextRef.current
      ) {
        const sid = typeof status.mediaSessionId === 'number' ? status.mediaSessionId : Date.now();
        if (sid !== lastFinishedSeqRef.current) {
          lastFinishedSeqRef.current = sid;
          isLoadingNextRef.current = true;
          onTrackEndedRef.current?.();
        }
      }
    }).then((unsub) => {
      if (disposed) unsub();
      else removeListener = unsub;
    });

    return () => {
      disposed = true;
      removeListener();
    };
  }, []);

  // Automatically keep available Chromecast devices populated & synced in real time on native
  useEffect(() => {
    if (!isCapacitorNative() || !hasNativeOfflineScanner()) return;
    let disposed = false;
    let removeDevicesListener = () => {};

    void getNativeDiscoveredCastDevices().then((cached) => {
      if (disposed || !Array.isArray(cached) || cached.length === 0) return;
      setDevices(cached);
    });

    void addNativeCastDevicesListener((liveDevices) => {
      if (disposed) return;
      setDevices(liveDevices);
    }).then((unsub) => {
      if (disposed) unsub();
      else removeDevicesListener = unsub;
    });

    // Trigger an initial background warm-scan so devices appear immediately when Cast modal opens
    void discoverNativeCastDevices(2200)
      .then((found) => {
        if (!disposed && Array.isArray(found) && found.length > 0) {
          setDevices(found);
        }
      })
      .catch(() => {});

    return () => {
      disposed = true;
      removeDevicesListener();
    };
  }, []);

  const ensureWebCastSdk = useCallback(async (): Promise<WebCastWindow> => {
    const w = window as unknown as WebCastWindow;
    if (w.cast?.framework?.CastContext && w.chrome?.cast) {
      return w;
    }
    await new Promise<void>((resolve, reject) => {
      const existing = document.querySelector<HTMLScriptElement>('script[data-tnhac-cast-sdk="1"]');
      const timer = window.setTimeout(() => {
        reject(new Error('Trình duyệt hiện tại chưa hỗ trợ Google Cast Sender (hãy dùng Chrome hoặc ứng dụng TNhac APK).'));
      }, 4500);

      w.__onGCastApiAvailable = (avail) => {
        window.clearTimeout(timer);
        if (avail && w.cast?.framework?.CastContext) {
          try {
            w.cast.framework.CastContext.getInstance().setOptions({
              receiverApplicationId:
                w.chrome?.cast?.media?.DEFAULT_MEDIA_RECEIVER_APP_ID || 'CC1AD845',
              autoJoinPolicy:
                w.chrome?.cast?.AutoJoinPolicy?.ORIGIN_SCOPED || 'origin_scoped',
            });
          } catch {
            // ignore re-init
          }
          resolve();
        } else {
          reject(new Error('Không khởi tạo được Google Cast Web Sender.'));
        }
      };

      if (!existing) {
        const s = document.createElement('script');
        s.src = 'https://www.gstatic.com/cv/js/sender/v1/cast_sender.js?loadCastFramework=1';
        s.async = true;
        s.dataset.tnhacCastSdk = '1';
        s.onerror = () => {
          window.clearTimeout(timer);
          reject(new Error('Không tải được thư viện Google Cast SDK.'));
        };
        document.head.appendChild(s);
      }
    });
    return w;
  }, []);

  const scanDevices = useCallback(async () => {
    setScanning(true);
    setCastError('');
    setCastMessage('');
    try {
      if (isCapacitorNative() && hasNativeOfflineScanner()) {
        const nativeDevices = await discoverNativeCastDevices(2800);
        setDevices(nativeDevices);
        if (nativeDevices.length === 0) {
          setCastMessage('Không tìm thấy thiết bị Chromecast / Google TV nào trong cùng mạng Wi-Fi.');
        }
        return;
      }

      // Desktop Chrome Web Sender fallback
      await ensureWebCastSdk();
      const webChooser: CastDeviceInfo = {
        id: 'web-chromecast-chooser',
        routeId: 'web-chromecast-chooser',
        name: 'Chọn thiết bị Chromecast qua trình duyệt',
        modelName: 'Google Cast Web Sender',
      };
      setDevices([webChooser]);
      setCastMessage('Bấm "Phát lên máy này" để mở hộp thoại chọn Chromecast của trình duyệt.');
    } catch (err) {
      setCastError(err instanceof Error ? err.message : 'Lỗi khi dò tìm thiết bị Chromecast.');
    } finally {
      setScanning(false);
    }
  }, [ensureWebCastSdk]);

  const castTrack = useCallback(
    async (device: CastDeviceInfo, track: Track, startTimeSec = 0) => {
      setCasting(true);
      setCastError('');
      setCastMessage('');
      isLoadingNextRef.current = true;
      try {
        const mimeType = mimeFromFileName(
          track.fileName || (track.format ? `track.${track.format}` : '')
        );

        if (isCapacitorNative() && hasNativeOfflineScanner()) {
          let streamUrl = '';
          let coverUrl = track.coverUrl || '';

          if (track.source === 'offline') {
            const info = await getNativeServerInfo();
            if (info?.lanBaseUrl && track.localObjectUrl) {
              streamUrl = toLanProxyUrl(track.localObjectUrl, info.lanBaseUrl) || '';
              coverUrl = toLanProxyUrl(track.coverUrl, info.lanBaseUrl) || '';
            } else if (track.lanStreamUrl) {
              streamUrl = track.lanStreamUrl;
              coverUrl = track.lanCoverUrl || coverUrl;
            }
          } else {
            streamUrl = resolveApiUrl(`/api/tracks/${encodeURIComponent(track.id)}/stream`);
            if (coverUrl && coverUrl.startsWith('/')) {
              coverUrl = resolveApiUrl(coverUrl);
            }
          }

          if (!streamUrl || streamUrl.startsWith('blob:')) {
            throw new Error('Không tạo được liên kết HTTP nội bộ (NanoHTTPD) để Chromecast phát tệp này.');
          }

          const res = await castToNativeChromecast({
            routeId: device.routeId || device.id,
            id: device.id,
            deviceId: (device as CastDeviceInfo & { deviceId?: string }).deviceId || device.id,
            deviceName: device.name,
            streamUrl,
            title: track.title,
            artist: track.artist,
            album: track.album,
            coverUrl,
            mimeType,
            startTimeSec,
          });
          setActiveDevice({
            ...device,
            name: res.deviceName || device.name,
            isConnected: true,
          });
          setCastMessage(`Đang phát "${track.title}" lên ${res.deviceName || device.name}`);
          return;
        }

        // Web Chrome Cast Sender fallback
        if (track.source === 'offline') {
          throw new Error(
            'Phát nhạc Offline trên máy qua Chromecast cần ứng dụng TNhac APK (NanoHTTPD nội bộ hỗ trợ Range).'
          );
        }

        const w = await ensureWebCastSdk();
        const ctx = w.cast!.framework!.CastContext.getInstance();
        let session = ctx.getCurrentSession();
        if (!session) {
          await ctx.requestSession();
          session = ctx.getCurrentSession();
        }
        if (!session) {
          throw new Error('Chưa chọn thiết bị Chromecast.');
        }

        const streamUrl = resolveApiUrl(`/api/tracks/${encodeURIComponent(track.id)}/stream`);
        const mediaInfo = new w.chrome!.cast!.media!.MediaInfo(streamUrl, mimeType);
        mediaInfo.streamType = w.chrome?.cast?.media?.StreamType?.BUFFERED || 'BUFFERED';
        const meta = new w.chrome!.cast!.media!.GenericMediaMetadata();
        meta.title = track.title;
        meta.subtitle = track.artist;
        if (track.coverUrl && w.chrome?.cast?.Image) {
          const absCover = track.coverUrl.startsWith('/') ? resolveApiUrl(track.coverUrl) : track.coverUrl;
          if (/^https?:\/\//i.test(absCover)) {
            meta.images = [new w.chrome.cast.Image(absCover)];
          }
        }
        mediaInfo.metadata = meta;

        const req = new w.chrome!.cast!.media!.LoadRequest(mediaInfo);
        req.autoplay = true;
        req.currentTime = Math.max(0, startTimeSec);
        await session.loadMedia(req);

        const friendlyName = session.getCastDevice()?.friendlyName || device.name;
        const connectedDev: CastDeviceInfo = {
          ...device,
          name: friendlyName,
          isConnected: true,
        };
        setActiveDevice(connectedDev);
        setCastStatus({
          isConnected: true,
          state: 'playing',
          idleReason: 'none',
          deviceName: friendlyName,
          volume: session.getVolume(),
        });
        setCastMessage(`Đang phát "${track.title}" lên ${friendlyName}`);

        const mediaSession = session.getMediaSession();
        if (mediaSession) {
          const onUpdate = () => {
            const st = mediaSession.playerState?.toLowerCase() || 'unknown';
            const reason = mediaSession.idleReason?.toLowerCase() || 'none';
            if (st === 'idle' && reason === 'finished' && autoNextRef.current) {
              mediaSession.removeUpdateListener(onUpdate);
              onTrackEndedRef.current?.();
            }
          };
          mediaSession.addUpdateListener(onUpdate);
        }
      } catch (err) {
        isLoadingNextRef.current = false;
        setCastError(err instanceof Error ? err.message : 'Lỗi phát nhạc lên Chromecast.');
      } finally {
        setCasting(false);
      }
    },
    [ensureWebCastSdk]
  );

  const controlPlayback = useCallback(
    async (
      action: 'play' | 'pause' | 'resume' | 'stop' | 'seek' | 'volume' | 'mute',
      controlOpts?: { seekSec?: number; volume?: number; muted?: boolean }
    ) => {
      if (!activeDevice) return;
      setCastError('');
      try {
        if (isCapacitorNative() && hasNativeOfflineScanner()) {
          if (action === 'stop') {
            await disconnectNativeCast();
            setActiveDevice(null);
            setCastStatus({ isConnected: false, state: 'disconnected', idleReason: 'stopped' });
            setCastMessage('Đã ngắt kết nối Chromecast.');
            return;
          }
          await nativeCastControl({
            action,
            seekSec: controlOpts?.seekSec,
            volume: controlOpts?.volume,
            muted: controlOpts?.muted,
          });
          return;
        }

        const w = window as unknown as WebCastWindow;
        const ctx = w.cast?.framework?.CastContext.getInstance();
        const session = ctx?.getCurrentSession();
        if (!ctx || !session) return;
        const media = session.getMediaSession();

        if (action === 'stop') {
          ctx.endCurrentSession(true);
          setActiveDevice(null);
          setCastStatus({ isConnected: false, state: 'disconnected', idleReason: 'stopped' });
          setCastMessage('Đã ngắt kết nối Chromecast.');
          return;
        }
        if (action === 'pause' && media) {
          media.pause(null);
        } else if ((action === 'resume' || action === 'play') && media) {
          media.play(null);
        } else if (action === 'seek' && media && w.chrome?.cast?.media?.SeekRequest) {
          const sReq = new w.chrome.cast.media.SeekRequest();
          sReq.currentTime = Math.max(0, controlOpts?.seekSec || 0);
          media.seek(sReq);
        } else if (action === 'volume' && typeof controlOpts?.volume === 'number') {
          await session.setVolume(Math.max(0, Math.min(1, controlOpts.volume / 100)));
        }
      } catch (err) {
        setCastError(err instanceof Error ? err.message : 'Điều khiển Chromecast thất bại.');
      }
    },
    [activeDevice]
  );

  const openSystemCastChooser = useCallback(
    async (track: Track, startTimeSec = 0) => {
      if (!isCapacitorNative() || !hasNativeOfflineScanner()) {
        await scanDevices();
        return;
      }
      setCasting(true);
      setCastError('');
      setCastMessage('');
      isLoadingNextRef.current = true;
      try {
        const mimeType = mimeFromFileName(
          track.fileName || (track.format ? `track.${track.format}` : '')
        );
        let streamUrl = '';
        let coverUrl = track.coverUrl || '';

        if (track.source === 'offline') {
          const info = await getNativeServerInfo();
          if (info?.lanBaseUrl && track.localObjectUrl) {
            streamUrl = toLanProxyUrl(track.localObjectUrl, info.lanBaseUrl) || '';
            coverUrl = toLanProxyUrl(track.coverUrl, info.lanBaseUrl) || '';
          } else if (track.lanStreamUrl) {
            streamUrl = track.lanStreamUrl;
            coverUrl = track.lanCoverUrl || coverUrl;
          }
        } else {
          streamUrl = resolveApiUrl(`/api/tracks/${encodeURIComponent(track.id)}/stream`);
          if (coverUrl && coverUrl.startsWith('/')) {
            coverUrl = resolveApiUrl(coverUrl);
          }
        }

        if (!streamUrl || streamUrl.startsWith('blob:')) {
          throw new Error('Không tạo được liên kết HTTP nội bộ (NanoHTTPD) để Chromecast phát tệp này.');
        }

        const res = await openNativeCastChooserDialog({
          streamUrl,
          title: track.title,
          artist: track.artist,
          album: track.album,
          coverUrl,
          mimeType,
          startTimeSec,
        });
        setActiveDevice({
          id: res.deviceName || 'chromecast',
          routeId: res.deviceName || 'chromecast',
          name: res.deviceName || 'Chromecast',
          isConnected: true,
        });
        setCastMessage(`Đang phát "${track.title}" lên ${res.deviceName || 'Chromecast'}`);
      } catch (err) {
        isLoadingNextRef.current = false;
        const msg = err instanceof Error ? err.message : 'Lỗi kết nối Chromecast.';
        if (!/đã đóng|cancelled/i.test(msg)) {
          setCastError(msg);
        }
      } finally {
        setCasting(false);
      }
    },
    [scanDevices]
  );

  const disconnect = useCallback(async () => {
    await controlPlayback('stop');
  }, [controlPlayback]);

  return {
    devices,
    scanning,
    casting,
    activeDevice,
    castStatus,
    autoNext,
    setAutoNext,
    castMessage,
    castError,
    scanDevices,
    castTrack,
    openSystemCastChooser,
    controlPlayback,
    disconnect,
  };
}
