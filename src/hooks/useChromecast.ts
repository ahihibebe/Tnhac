import { Capacitor } from '@capacitor/core';
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import type { Track } from '../types/music';
import { openNativeCastSettings } from '../utils/offlineScanner';

interface RemotePlaybackLike {
  state?: 'connecting' | 'connected' | 'disconnected';
  prompt?: () => Promise<void>;
  watchAvailability?: (callback: (available: boolean) => void) => Promise<number>;
  cancelWatchAvailability?: (id?: number) => Promise<void>;
  addEventListener?: (type: string, listener: EventListener) => void;
  removeEventListener?: (type: string, listener: EventListener) => void;
}

interface CastImageCtor {
  new (url: string): unknown;
}

interface MusicTrackMediaMetadataInstance {
  title?: string;
  artist?: string;
  albumName?: string;
  images?: unknown[];
}

interface MediaInfoInstance {
  metadata?: MusicTrackMediaMetadataInstance;
}

interface CastSessionLike {
  getCastDevice?: () => { friendlyName?: string };
  getMediaSession?: () => CastMediaSessionLike | null;
  loadMedia: (request: unknown) => Promise<void>;
  endSession: (stopCasting: boolean) => void;
  setVolume?: (volume: number) => Promise<void>;
}

interface CastMediaSessionLike {
  playerState?: 'IDLE' | 'PLAYING' | 'PAUSED' | 'BUFFERING';
  play?: (req: unknown, ok?: () => void, err?: (e: unknown) => void) => void;
  pause?: (req: unknown, ok?: () => void, err?: (e: unknown) => void) => void;
  seek?: (req: unknown, ok?: () => void, err?: (e: unknown) => void) => void;
}

interface CastContextLike {
  setOptions: (opts: Record<string, unknown>) => void;
  getCastState?: () => string;
  getCurrentSession: () => CastSessionLike | null;
  requestSession: () => Promise<void>;
  addEventListener: (type: string, handler: () => void) => void;
  removeEventListener: (type: string, handler: () => void) => void;
}

declare global {
  interface Window {
    __onGCastApiAvailable?: (isAvailable: boolean) => void;
    cast?: {
      framework?: {
        CastContext: { getInstance: () => CastContextLike };
        CastContextEventType: {
          CAST_STATE_CHANGED: string;
          SESSION_STATE_CHANGED: string;
        };
        CastState: {
          NO_DEVICES_AVAILABLE: string;
          NOT_CONNECTED: string;
          CONNECTING: string;
          CONNECTED: string;
        };
      };
    };
    chrome?: {
      cast?: {
        AutoJoinPolicy: { ORIGIN_SCOPED: string };
        Image: CastImageCtor;
        Volume?: new (level: number, muted: boolean) => unknown;
        media: {
          DEFAULT_MEDIA_RECEIVER_APP_ID: string;
          MediaInfo: new (contentId: string, contentType: string) => MediaInfoInstance;
          MusicTrackMediaMetadata: new () => MusicTrackMediaMetadataInstance;
          LoadRequest: new (mediaInfo: MediaInfoInstance) => unknown;
          PlayRequest: new () => unknown;
          PauseRequest: new () => unknown;
          SeekRequest: new () => { currentTime: number };
        };
      };
    };
  }
}

function getAudioMimeForCast(format: string): string {
  switch (format.toLowerCase()) {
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
    case 'aac':
      return 'audio/mp4';
    case 'webm':
      return 'audio/webm';
    default:
      return 'audio/mpeg';
  }
}

export interface CastPromptResult {
  openedNativePicker: boolean;
  reason?: string;
}

export function useChromecast(
  audioRef: RefObject<HTMLAudioElement | null>,
  plainAudioRef?: RefObject<HTMLAudioElement | null>
) {
  const [sdkReady, setSdkReady] = useState(false);
  const [castAvailable, setCastAvailable] = useState(false);
  const [castConnected, setCastConnected] = useState(false);
  const [castDeviceName, setCastDeviceName] = useState('');
  const [castPlaying, setCastPlaying] = useState(false);
  const [castVolume, setCastVolume] = useState(0.85);
  const [remoteSupported, setRemoteSupported] = useState(false);
  const [castStatusText, setCastStatusText] = useState('');

  const syncCastSessionState = useCallback(() => {
    const framework = window.cast?.framework;
    if (!framework) return;
    try {
      const ctx = framework.CastContext.getInstance();
      const castState = ctx.getCastState?.() || '';
      setCastAvailable(castState !== framework.CastState.NO_DEVICES_AVAILABLE);

      const session = ctx.getCurrentSession();
      if (session) {
        setCastConnected(true);
        setCastDeviceName(session.getCastDevice?.()?.friendlyName || 'Chromecast TV');
        const media = session.getMediaSession?.();
        setCastPlaying(media?.playerState === 'PLAYING' || media?.playerState === 'BUFFERING');
      } else {
        setCastConnected(false);
        setCastDeviceName('');
        setCastPlaying(false);
      }
    } catch {
      // Ignore CastContext read issues
    }
  }, []);

  // Load Google Cast Web Sender SDK once
  useEffect(() => {
    const initFramework = () => {
      const framework = window.cast?.framework;
      const chromeCast = window.chrome?.cast;
      if (!framework || !chromeCast) return;

      try {
        const ctx = framework.CastContext.getInstance();
        ctx.setOptions({
          receiverApplicationId: chromeCast.media.DEFAULT_MEDIA_RECEIVER_APP_ID,
          autoJoinPolicy: chromeCast.AutoJoinPolicy.ORIGIN_SCOPED,
        });
        ctx.addEventListener(
          framework.CastContextEventType.CAST_STATE_CHANGED,
          syncCastSessionState
        );
        ctx.addEventListener(
          framework.CastContextEventType.SESSION_STATE_CHANGED,
          syncCastSessionState
        );
        setSdkReady(true);
        syncCastSessionState();
      } catch {
        setSdkReady(false);
      }
    };

    if (window.cast?.framework && window.chrome?.cast) {
      initFramework();
      return;
    }

    window.__onGCastApiAvailable = (isAvailable: boolean) => {
      if (isAvailable) {
        initFramework();
      }
    };

    const existingScript = document.querySelector<HTMLScriptElement>(
      'script[data-google-cast-sender="1"]'
    );
    if (!existingScript) {
      const script = document.createElement('script');
      script.src = 'https://www.gstatic.com/cv/js/sender/v1/cast_sender.js?loadCastFramework=1';
      script.async = true;
      script.dataset.googleCastSender = '1';
      document.head.appendChild(script);
    }

    return () => {
      const framework = window.cast?.framework;
      if (!framework) return;
      try {
        const ctx = framework.CastContext.getInstance();
        ctx.removeEventListener(
          framework.CastContextEventType.CAST_STATE_CHANGED,
          syncCastSessionState
        );
        ctx.removeEventListener(
          framework.CastContextEventType.SESSION_STATE_CHANGED,
          syncCastSessionState
        );
      } catch {
        // Ignore cleanup errors
      }
    };
  }, [syncCastSessionState]);

  // Detect HTML5 Remote Playback API support on <audio>
  const remoteWatcherIdRef = useRef<number | null>(null);
  useEffect(() => {
    const audioEl = audioRef.current as (HTMLAudioElement & { remote?: RemotePlaybackLike }) | null;
    if (!audioEl?.remote) return;

    const remote = audioEl.remote;
    setRemoteSupported(typeof remote.prompt === 'function');

    const handleStateChange = () => {
      if (remote.state === 'connected') {
        setCastConnected(true);
        setCastDeviceName((prev) => prev || 'Thiết bị TV / Wi-Fi');
      } else if (remote.state === 'disconnected' && !window.cast?.framework?.CastContext.getInstance().getCurrentSession()) {
        setCastConnected(false);
        setCastDeviceName('');
      }
    };

    remote.addEventListener?.('connect', handleStateChange);
    remote.addEventListener?.('connecting', handleStateChange);
    remote.addEventListener?.('disconnect', handleStateChange);

    if (typeof remote.watchAvailability === 'function') {
      remote
        .watchAvailability((available) => {
          if (available) setCastAvailable(true);
        })
        .then((id) => {
          remoteWatcherIdRef.current = id;
        })
        .catch(() => {});
    }

    return () => {
      remote.removeEventListener?.('connect', handleStateChange);
      remote.removeEventListener?.('connecting', handleStateChange);
      remote.removeEventListener?.('disconnect', handleStateChange);
      if (remoteWatcherIdRef.current !== null && typeof remote.cancelWatchAvailability === 'function') {
        remote.cancelWatchAvailability(remoteWatcherIdRef.current).catch(() => {});
      }
    };
  }, [audioRef]);

  const loadTrackToCast = useCallback(
    async (track: Track, streamUrl: string, coverUrl: string): Promise<boolean> => {
      if (track.source === 'offline') {
        setCastStatusText(
          'Bài hát Offline trên máy chưa thể truyền trực tiếp qua Wi-Fi tới TV. Hãy chọn bài Online hoặc tải bài lên kho Online.'
        );
        return false;
      }

      const framework = window.cast?.framework;
      const chromeCast = window.chrome?.cast;
      if (!framework || !chromeCast) return false;

      const session = framework.CastContext.getInstance().getCurrentSession();
      if (!session) return false;

      try {
        const absAudioUrl = new URL(streamUrl, window.location.origin).href;
        const absCoverUrl = new URL(coverUrl, window.location.origin).href;
        const mediaInfo = new chromeCast.media.MediaInfo(
          absAudioUrl,
          getAudioMimeForCast(track.format)
        );
        const metadata = new chromeCast.media.MusicTrackMediaMetadata();
        metadata.title = track.title;
        metadata.artist = track.artist;
        metadata.albumName = track.album || 'TNhac';
        metadata.images = [new chromeCast.Image(absCoverUrl)];
        mediaInfo.metadata = metadata;

        const req = new chromeCast.media.LoadRequest(mediaInfo);
        await session.loadMedia(req);
        setCastPlaying(true);
        setCastStatusText('');
        return true;
      } catch {
        setCastStatusText('Không thể gửi luồng âm thanh tới Chromecast TV.');
        return false;
      }
    },
    []
  );

  const requestCastSession = useCallback(async (): Promise<CastPromptResult> => {
    setCastStatusText('');

    // 1. Prefer Google Cast Web Sender Framework (works with full MusicTrack metadata & artwork)
    const framework = window.cast?.framework;
    const chromeCast = window.chrome?.cast;
    if (framework) {
      try {
        const ctx = framework.CastContext.getInstance();
        if (!sdkReady && chromeCast) {
          ctx.setOptions({
            receiverApplicationId: chromeCast.media.DEFAULT_MEDIA_RECEIVER_APP_ID,
            autoJoinPolicy: chromeCast.AutoJoinPolicy.ORIGIN_SCOPED,
          });
          setSdkReady(true);
        }
        await ctx.requestSession();
        syncCastSessionState();
        return { openedNativePicker: true };
      } catch (err) {
        const errCode = typeof err === 'string' ? err : (err as { code?: string })?.code || '';
        if (errCode === 'cancel') {
          return { openedNativePicker: true };
        }
      }
    }

    // 2. Fallback to HTML5 Remote Playback API on active <audio>
    const candidates = [plainAudioRef?.current, audioRef.current].filter(
      (el): el is HTMLAudioElement & { remote?: RemotePlaybackLike } => Boolean(el)
    );
    const activeCandidate =
      candidates.find((el) => Boolean(el.getAttribute('src')) && el.remote?.prompt) ||
      candidates.find((el) => Boolean(el.remote?.prompt));

    if (activeCandidate?.remote && typeof activeCandidate.remote.prompt === 'function') {
      try {
        await activeCandidate.remote.prompt();
        return { openedNativePicker: true };
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return { openedNativePicker: true };
        }
        if (err instanceof DOMException && err.name === 'NotFoundError') {
          return {
            openedNativePicker: false,
            reason: 'Không tìm thấy TV hoặc thiết bị Chromecast nào đang bật trên cùng mạng Wi-Fi.',
          };
        }
      }
    }

    if (Capacitor.isNativePlatform()) {
      return {
        openedNativePicker: false,
        reason: 'Trên ứng dụng Android, hãy bấm "Mở Cast / Truyền màn hình" để kết nối với Tivi cùng mạng Wi-Fi.',
      };
    }

    return {
      openedNativePicker: false,
      reason:
        'Không tìm thấy hộp thoại Cast tự động trên khung trình duyệt này. Hãy dùng Chrome (menu ⋮ → Truyền / Cast) cùng mạng Wi-Fi với Tivi.',
    };
  }, [audioRef, plainAudioRef, sdkReady, syncCastSessionState]);

  const toggleCastPlayPause = useCallback(() => {
    const session = window.cast?.framework?.CastContext.getInstance().getCurrentSession();
    const media = session?.getMediaSession?.();
    const chromeCast = window.chrome?.cast;
    if (!media || !chromeCast) return;

    if (media.playerState === 'PLAYING' || media.playerState === 'BUFFERING') {
      media.pause?.(new chromeCast.media.PauseRequest(), () => setCastPlaying(false));
    } else {
      media.play?.(new chromeCast.media.PlayRequest(), () => setCastPlaying(true));
    }
  }, []);

  const setCastVolumeLevel = useCallback(async (level: number) => {
    const clamped = Math.max(0, Math.min(1, level));
    setCastVolume(clamped);
    const session = window.cast?.framework?.CastContext.getInstance().getCurrentSession();
    if (session?.setVolume) {
      try {
        await session.setVolume(clamped);
      } catch {
        // Ignore volume error
      }
    }
  }, []);

  const stopCasting = useCallback(() => {
    try {
      const session = window.cast?.framework?.CastContext.getInstance().getCurrentSession();
      session?.endSession(true);
    } catch {
      // Ignore
    }
    setCastConnected(false);
    setCastDeviceName('');
    setCastPlaying(false);
    setCastStatusText('');
  }, []);

  return {
    sdkReady,
    castAvailable,
    castConnected,
    castDeviceName,
    castPlaying,
    castVolume,
    remoteSupported,
    castStatusText,
    setCastStatusText,
    requestCastSession,
    openNativeCastSettings,
    loadTrackToCast,
    toggleCastPlayPause,
    setCastVolumeLevel,
    stopCasting,
  };
}
