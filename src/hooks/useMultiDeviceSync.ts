import { useCallback, useEffect, useRef, useState } from 'react';
import { getServerBaseUrl, isCapacitorNative } from '../utils/api';
import { getNativeDeviceName } from '../utils/offlineScanner';

export interface SyncTrackMeta {
  id: string;
  title: string;
  artist: string;
  album: string;
  format: string;
  fileName?: string;
  fileSize?: number;
  duration?: number;
  source?: 'b2' | 'local' | 'offline';
  coverUrl?: string;
  hostClientId?: string;
  lanStreamUrl?: string;
  lanCoverUrl?: string;
}

export interface SyncSignalMessage {
  fromClientId: string;
  signalType: string;
  payload: unknown;
}

export interface SyncClientInfo {
  clientId: string;
  deviceName: string;
  joinedAt: number;
}

export interface SyncRoomState {
  roomId: string;
  trackId: string | null;
  trackMeta: SyncTrackMeta | null;
  isPlaying: boolean;
  positionSec: number;
  updatedAtMs: number;
  updatedByClientId: string | null;
  clients: SyncClientInfo[];
}

export type SyncCommandPayload =
  | {
      action: 'track';
      trackId: string;
      trackMeta: SyncTrackMeta;
      positionSec?: number;
      isPlaying?: boolean;
    }
  | {
      action: 'play';
      trackId?: string;
      trackMeta?: SyncTrackMeta;
      positionSec: number;
    }
  | {
      action: 'pause';
      positionSec: number;
    }
  | {
      action: 'seek';
      positionSec: number;
    };

const CLIENT_ID_SESSION_KEY = 'tnhac_sync_client_id_v1';
const DEVICE_NAME_STORAGE_KEY = 'tnhac_sync_device_name_v1';
const DEVICE_NAME_CUSTOM_KEY = 'tnhac_sync_device_name_custom_v1';
const ROOM_ID_STORAGE_KEY = 'tnhac_sync_room_id_v1';

const LEGACY_GENERIC_DEVICE_NAMES = new Set([
  'Android TNhac',
  'Điện thoại Android',
  'Thiết bị iOS',
  'Máy tính Mac',
  'Máy tính Windows',
  'Trình duyệt TNhac',
]);

interface NavigatorUaDataLike {
  platform?: string;
  mobile?: boolean;
  getHighEntropyValues?: (hints: string[]) => Promise<{
    model?: string;
    platform?: string;
  }>;
}

function getOrCreateClientId(): string {
  try {
    const existing = sessionStorage.getItem(CLIENT_ID_SESSION_KEY);
    if (existing) return existing;
    const generated = `dev-${crypto.randomUUID().slice(0, 8)}`;
    sessionStorage.setItem(CLIENT_ID_SESSION_KEY, generated);
    return generated;
  } catch {
    return `dev-${Math.random().toString(36).slice(2, 10)}`;
  }
}

function mapPlatformLabel(platform?: string): string {
  const lower = (platform || '').trim().toLowerCase();
  if (!lower) return '';
  if (lower.includes('win')) return 'PC Windows';
  if (lower.includes('mac')) return 'MacBook / Mac';
  if (lower.includes('chrome os') || lower.includes('cros')) return 'Chromebook';
  if (lower.includes('android')) return 'Điện thoại Android';
  if (lower.includes('ios') || lower.includes('iphone')) return 'iPhone';
  if (lower.includes('ipad')) return 'iPad';
  if (lower.includes('linux')) return 'Máy tính Linux';
  return platform!.trim();
}

function parseSynchronousDeviceName(): string {
  if (typeof navigator === 'undefined') return 'Thiết bị TNhac';
  const ua = navigator.userAgent || '';

  if (/Android/i.test(ua)) {
    const match = /Android[^;]*;\s*([^;)]+?)(?:\s+Build\/|[;)])/i.exec(ua);
    const candidate = match?.[1]?.trim() || '';
    if (
      candidate &&
      candidate.toUpperCase() !== 'K' &&
      !/^android/i.test(candidate) &&
      !/^(wv|mobile|linux|u)$/i.test(candidate)
    ) {
      return candidate.slice(0, 40);
    }
    const uaData = (navigator as Navigator & { userAgentData?: NavigatorUaDataLike })
      .userAgentData;
    if (uaData?.mobile === false) return 'Máy tính bảng Android';
    return 'Điện thoại Android';
  }

  if (/iPhone/i.test(ua)) return 'iPhone';
  if (/iPad/i.test(ua)) return 'iPad';
  if (/iPod/i.test(ua)) return 'iPod';

  const uaData = (navigator as Navigator & { userAgentData?: NavigatorUaDataLike }).userAgentData;
  if (uaData?.platform) {
    const mapped = mapPlatformLabel(uaData.platform);
    if (mapped) return mapped;
  }

  if (/Macintosh|Mac OS X/i.test(ua)) return 'MacBook / Mac';
  if (/Windows/i.test(ua)) return 'PC Windows';
  if (/CrOS/i.test(ua)) return 'Chromebook';
  if (/Linux/i.test(ua)) return 'Máy tính Linux';
  return 'Thiết bị TNhac';
}

function getCustomSavedDeviceName(): string | null {
  try {
    const saved = localStorage.getItem(DEVICE_NAME_STORAGE_KEY)?.trim() || '';
    const isCustom = localStorage.getItem(DEVICE_NAME_CUSTOM_KEY) === '1';
    if (!saved) return null;
    if (isCustom && !LEGACY_GENERIC_DEVICE_NAMES.has(saved)) {
      return saved;
    }
    if (!LEGACY_GENERIC_DEVICE_NAMES.has(saved) && isCustom) {
      return saved;
    }
  } catch {
    // Ignore storage error
  }
  return null;
}

function getDefaultDeviceName(): string {
  return getCustomSavedDeviceName() || parseSynchronousDeviceName();
}

async function detectRealDeviceName(): Promise<string> {
  if (isCapacitorNative()) {
    const nativeName = await getNativeDeviceName();
    if (nativeName) return nativeName.slice(0, 40);
  }

  if (typeof navigator !== 'undefined') {
    const uaData = (navigator as Navigator & { userAgentData?: NavigatorUaDataLike })
      .userAgentData;
    if (uaData?.getHighEntropyValues) {
      try {
        const hints = await uaData.getHighEntropyValues(['model', 'platform']);
        const model = hints.model?.trim() || '';
        if (model && model.toUpperCase() !== 'K') {
          return model.slice(0, 40);
        }
        const platformName = mapPlatformLabel(hints.platform);
        if (platformName) return platformName.slice(0, 40);
      } catch {
        // Ignore Client Hints permission/rejection
      }
    }
  }

  return parseSynchronousDeviceName();
}

function getSavedRoomId(): string {
  try {
    const saved = localStorage.getItem(ROOM_ID_STORAGE_KEY);
    if (saved && saved.trim()) return saved.trim().toUpperCase();
  } catch {
    // Ignore
  }
  return 'TNHAC';
}

function resolveSyncWebSocketUrl(): string | null {
  const configuredServer = getServerBaseUrl();
  const baseHttp = configuredServer || (typeof window !== 'undefined' ? window.location.origin : '');
  if (!baseHttp) return null;
  if (isCapacitorNative() && !configuredServer) {
    return null;
  }
  try {
    const parsed = new URL(baseHttp);
    const wsProtocol = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${wsProtocol}//${parsed.host}/ws/sync`;
  } catch {
    return null;
  }
}

export function useMultiDeviceSync() {
  const [clientId] = useState<string>(getOrCreateClientId);
  const [roomId, setRoomId] = useState<string>(getSavedRoomId);
  const [deviceName, setDeviceName] = useState<string>(getDefaultDeviceName);
  const detectedDeviceNameRef = useRef<string>(parseSynchronousDeviceName());
  const [wsConnected, setWsConnected] = useState(false);
  const [joined, setJoined] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [roomState, setRoomState] = useState<SyncRoomState | null>(null);
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const [syncError, setSyncError] = useState('');

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const pingIntervalRef = useRef<number | null>(null);
  const retryDelayRef = useRef(1500);
  const shouldStayJoinedRef = useRef(false);
  const signalListenersRef = useRef<Set<(msg: SyncSignalMessage) => void>>(new Set());
  const joinConfigRef = useRef<{
    roomId: string;
    deviceName: string;
    initialTrack?: SyncTrackMeta | null;
    initialPositionSec?: number;
    initialIsPlaying?: boolean;
  } | null>(null);

  const clearTimers = useCallback(() => {
    if (reconnectTimerRef.current !== null) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (pingIntervalRef.current !== null) {
      window.clearInterval(pingIntervalRef.current);
      pingIntervalRef.current = null;
    }
  }, []);

  const closeSocketOnly = useCallback(() => {
    clearTimers();
    const sock = wsRef.current;
    wsRef.current = null;
    if (sock) {
      sock.onopen = null;
      sock.onmessage = null;
      sock.onerror = null;
      sock.onclose = null;
      try {
        sock.close();
      } catch {
        // Ignore close failure
      }
    }
  }, [clearTimers]);

  const sendPayload = useCallback((payload: unknown): boolean => {
    const sock = wsRef.current;
    if (!sock || sock.readyState !== WebSocket.OPEN) return false;
    sock.send(JSON.stringify(payload));
    return true;
  }, []);

  const connectAndJoin = useCallback(() => {
    const wsUrl = resolveSyncWebSocketUrl();
    if (!wsUrl) {
      setConnecting(false);
      setJoined(false);
      shouldStayJoinedRef.current = false;
      setSyncError(
        'Vui lòng nhập Địa chỉ máy chủ trong Cài đặt → Quản trị trước khi đồng bộ nhiều thiết bị trên APK.'
      );
      return;
    }

    closeSocketOnly();
    setConnecting(true);
    setSyncError('');

    try {
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        if (wsRef.current !== ws) return;
        retryDelayRef.current = 1500;
        setWsConnected(true);
        setConnecting(false);
        setSyncError('');

        ws.send(JSON.stringify({ type: 'sync:ping', t0: Date.now() }));
        const cfg = joinConfigRef.current;
        if (cfg && shouldStayJoinedRef.current) {
          ws.send(
            JSON.stringify({
              type: 'sync:join',
              roomId: cfg.roomId,
              clientId,
              deviceName: cfg.deviceName,
              initialTrackId: cfg.initialTrack?.id,
              initialTrackMeta: cfg.initialTrack || undefined,
              initialPositionSec: cfg.initialPositionSec ?? 0,
              initialIsPlaying: cfg.initialIsPlaying ?? false,
            })
          );
          setJoined(true);
        }

        pingIntervalRef.current = window.setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'sync:ping', t0: Date.now() }));
          }
        }, 15000);
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data)) as {
            type?: string;
            t0?: number;
            serverNowMs?: number;
            state?: SyncRoomState;
            fromClientId?: string;
            signalType?: string;
            payload?: unknown;
          };

          if (msg.type === 'sync:pong' && typeof msg.serverNowMs === 'number') {
            const t1 = Date.now();
            const t0 = typeof msg.t0 === 'number' ? msg.t0 : t1;
            const midpoint = (t0 + t1) / 2;
            setClockOffsetMs(msg.serverNowMs - midpoint);
            return;
          }

          if (msg.type === 'sync:signal' && msg.fromClientId && msg.signalType) {
            const signalMsg: SyncSignalMessage = {
              fromClientId: msg.fromClientId,
              signalType: msg.signalType,
              payload: msg.payload ?? null,
            };
            signalListenersRef.current.forEach((listener) => {
              try {
                listener(signalMsg);
              } catch {
                // Ignore listener error
              }
            });
            return;
          }

          if (msg.type === 'sync:state' && msg.state) {
            if (typeof msg.serverNowMs === 'number') {
              setClockOffsetMs(msg.serverNowMs - Date.now());
            }
            setRoomState(msg.state);
            setJoined(true);
          }
        } catch {
          // Ignore malformed WS message
        }
      };

      ws.onerror = () => {
        if (wsRef.current !== ws) return;
        setSyncError('Không thể kết nối máy chủ đồng bộ phát nhạc.');
      };

      ws.onclose = () => {
        if (wsRef.current !== ws) return;
        clearTimers();
        wsRef.current = null;
        setWsConnected(false);
        setConnecting(false);

        if (shouldStayJoinedRef.current) {
          const delay = retryDelayRef.current;
          retryDelayRef.current = Math.min(5000, Math.round(delay * 1.5));
          reconnectTimerRef.current = window.setTimeout(() => {
            if (shouldStayJoinedRef.current) {
              connectAndJoin();
            }
          }, delay);
        } else {
          setJoined(false);
        }
      };
    } catch {
      setConnecting(false);
      setWsConnected(false);
      setSyncError('Trình duyệt không thể mở kết nối WebSocket đồng bộ.');
    }
  }, [clearTimers, clientId, closeSocketOnly]);

  useEffect(() => {
    let active = true;
    void detectRealDeviceName().then((realName) => {
      if (!active || !realName) return;
      detectedDeviceNameRef.current = realName;
      if (!getCustomSavedDeviceName()) {
        setDeviceName(realName);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    return () => {
      shouldStayJoinedRef.current = false;
      closeSocketOnly();
    };
  }, [closeSocketOnly]);

  const joinRoom = useCallback(
    (params: {
      roomId: string;
      deviceName: string;
      initialTrack?: SyncTrackMeta | null;
      initialPositionSec?: number;
      initialIsPlaying?: boolean;
    }) => {
      const normalizedRoom =
        params.roomId
          .trim()
          .toUpperCase()
          .replace(/[^A-Z0-9_-]/g, '')
          .slice(0, 24) || 'TNHAC';
      const trimmedName = params.deviceName.trim().slice(0, 40);
      const cleanName = trimmedName || detectedDeviceNameRef.current || getDefaultDeviceName();

      setRoomId(normalizedRoom);
      setDeviceName(cleanName);
      try {
        localStorage.setItem(ROOM_ID_STORAGE_KEY, normalizedRoom);
        if (trimmedName && trimmedName !== detectedDeviceNameRef.current) {
          localStorage.setItem(DEVICE_NAME_STORAGE_KEY, cleanName);
          localStorage.setItem(DEVICE_NAME_CUSTOM_KEY, '1');
        } else {
          localStorage.removeItem(DEVICE_NAME_CUSTOM_KEY);
          localStorage.removeItem(DEVICE_NAME_STORAGE_KEY);
        }
      } catch {
        // Ignore storage error
      }

      joinConfigRef.current = {
        roomId: normalizedRoom,
        deviceName: cleanName,
        initialTrack: params.initialTrack,
        initialPositionSec: params.initialPositionSec,
        initialIsPlaying: params.initialIsPlaying,
      };
      shouldStayJoinedRef.current = true;

      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        sendPayload({
          type: 'sync:join',
          roomId: normalizedRoom,
          clientId,
          deviceName: cleanName,
          initialTrackId: params.initialTrack?.id,
          initialTrackMeta: params.initialTrack || undefined,
          initialPositionSec: params.initialPositionSec ?? 0,
          initialIsPlaying: params.initialIsPlaying ?? false,
        });
        setJoined(true);
      } else {
        connectAndJoin();
      }
    },
    [clientId, connectAndJoin, sendPayload]
  );

  const leaveRoom = useCallback(() => {
    shouldStayJoinedRef.current = false;
    joinConfigRef.current = null;
    sendPayload({ type: 'sync:leave' });
    closeSocketOnly();
    setWsConnected(false);
    setJoined(false);
    setConnecting(false);
    setRoomState(null);
    setSyncError('');
  }, [closeSocketOnly, sendPayload]);

  const emitCommand = useCallback(
    (cmd: SyncCommandPayload) => {
      if (!shouldStayJoinedRef.current) return;
      sendPayload({
        type: 'sync:command',
        ...cmd,
      });
    },
    [sendPayload]
  );

  const sendSignal = useCallback(
    (toClientId: string, signalType: string, payload: unknown): boolean => {
      if (!shouldStayJoinedRef.current || !toClientId || !signalType) return false;
      return sendPayload({
        type: 'sync:signal',
        toClientId,
        signalType,
        payload,
      });
    },
    [sendPayload]
  );

  const subscribeSignals = useCallback((listener: (msg: SyncSignalMessage) => void) => {
    signalListenersRef.current.add(listener);
    return () => {
      signalListenersRef.current.delete(listener);
    };
  }, []);

  const estimateTargetPositionSec = useCallback(
    (state: SyncRoomState): number => {
      if (!state.isPlaying) return Math.max(0, state.positionSec);
      const serverNow = Date.now() + clockOffsetMs;
      const elapsedSec = Math.max(0, (serverNow - state.updatedAtMs) / 1000);
      return Math.max(0, state.positionSec + elapsedSec);
    },
    [clockOffsetMs]
  );

  return {
    clientId,
    roomId,
    setRoomId,
    deviceName,
    setDeviceName,
    wsConnected,
    joined,
    connecting,
    clients: roomState?.clients || [],
    roomState,
    clockOffsetMs,
    syncError,
    joinRoom,
    leaveRoom,
    emitCommand,
    sendSignal,
    subscribeSignals,
    estimateTargetPositionSec,
  };
}
