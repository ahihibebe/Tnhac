import { useCallback, useEffect, useRef, useState } from 'react';
import type { Track } from '../types/music';
import { getServerBaseUrl, isCapacitorNative, readJsonResponse, resolveApiUrl } from '../utils/api';
import {
  discoverNativeLanSyncRooms,
  getNativeDeviceName,
  getNativeServerInfo,
  startNativeLanSyncRoom,
  stopNativeLanSyncRoom,
  toLanProxyUrl,
  type NativeLanSyncRoomInfo,
} from '../utils/offlineScanner';

export interface SyncPeerInfo {
  clientId: string;
  deviceName: string;
  role: 'host' | 'guest';
  joinedAt?: number;
}

export interface RoomPlaybackState {
  track: Track | null;
  currentTime: number;
  isPlaying: boolean;
  updatedAt: number;
  hostClientId?: string;
}

interface UseMultiDeviceSyncOptions {
  onRemoteState: (state: RoomPlaybackState, action: string, serverTime: number) => void;
  onSignal?: (fromClientId: string, signalType: string, data: unknown) => void;
  onTunnel?: (fromClientId: string, payload: unknown) => void;
}

const CLIENT_ID_KEY = 'tnhac_sync_client_id_v1';
const DEVICE_NAME_KEY = 'tnhac_sync_device_name_v1';

function getOrCreateClientId(): string {
  try {
    const existing = localStorage.getItem(CLIENT_ID_KEY);
    if (existing) return existing;
    const id = `dev-${crypto.randomUUID().slice(0, 8)}`;
    localStorage.setItem(CLIENT_ID_KEY, id);
    return id;
  } catch {
    return `dev-${Math.random().toString(36).slice(2, 10)}`;
  }
}

async function detectRealMachineName(): Promise<string> {
  // 1. Native Android APK device name (e.g. "Samsung Galaxy S23")
  if (isCapacitorNative()) {
    const nativeName = await getNativeDeviceName();
    if (nativeName) return nativeName;
  }

  // 2. Chromium High-Entropy UserAgentData (Android Chrome model / platform)
  if (typeof navigator !== 'undefined') {
    const navAny = navigator as Navigator & {
      userAgentData?: {
        platform?: string;
        mobile?: boolean;
        getHighEntropyValues?: (hints: string[]) => Promise<{ model?: string; platform?: string }>;
      };
    };

    if (navAny.userAgentData?.getHighEntropyValues) {
      try {
        const info = await navAny.userAgentData.getHighEntropyValues(['model', 'platform']);
        const model = info.model?.trim();
        const platform = info.platform?.trim() || navAny.userAgentData.platform || '';
        if (model) {
          return platform ? `${model} (${platform})` : model;
        }
        if (platform === 'Windows') return 'Máy tính Windows';
        if (platform === 'macOS') return 'MacBook / Mac';
        if (platform === 'Chrome OS') return 'Chromebook';
        if (platform === 'Linux') return 'Máy tính Linux';
        if (platform === 'Android') return 'Điện thoại Android';
      } catch {
        // Fallback to UA string
      }
    }

    const ua = navigator.userAgent || '';
    if (/iPhone/i.test(ua)) return 'iPhone';
    if (/iPad/i.test(ua)) return 'iPad';
    if (/Android/i.test(ua)) {
      const m = /Android[^;]*;\s*([^)]+)\)/i.exec(ua);
      const rawModel = m?.[1]?.replace(/Build\/.*$/i, '').trim();
      if (rawModel && rawModel.toLowerCase() !== 'k' && rawModel.length > 2) {
        return rawModel;
      }
      return 'Điện thoại Android';
    }
    if (/Windows/i.test(ua)) return 'Máy tính Windows';
    if (/Macintosh|Mac OS X/i.test(ua)) return 'MacBook / Mac';
    if (/CrOS/i.test(ua)) return 'Chromebook';
    if (/Linux/i.test(ua)) return 'Máy tính Linux';
  }

  return 'Thiết bị TNhac';
}

export function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i += 1) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export function useMultiDeviceSync({
  onRemoteState,
  onSignal,
  onTunnel,
}: UseMultiDeviceSyncOptions) {
  const [clientId] = useState<string>(getOrCreateClientId);
  const [deviceName, setDeviceNameState] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(DEVICE_NAME_KEY);
      if (saved && saved !== 'Thiết bị của tôi' && !/^Thiết bị [A-Z0-9]{4}$/.test(saved)) {
        return saved;
      }
    } catch {
      // ignore
    }
    return 'Đang nhận tên máy...';
  });

  const [roomCode, setRoomCode] = useState<string>('');
  const [connected, setConnected] = useState<boolean>(false);
  const [connecting, setConnecting] = useState<boolean>(false);
  const [role, setRole] = useState<'host' | 'guest'>('guest');
  const [peers, setPeers] = useState<SyncPeerInfo[]>([]);
  const [clockOffsetMs, setClockOffsetMs] = useState<number>(0);
  const [rttMs, setRttMs] = useState<number>(0);
  const [syncError, setSyncError] = useState<string>('');
  const [syncModeLabel, setSyncModeLabel] = useState<string>('');
  const [discoveredLanRooms, setDiscoveredLanRooms] = useState<NativeLanSyncRoomInfo[]>([]);

  const wsRef = useRef<WebSocket | null>(null);
  const lanPollTimerRef = useRef<number | null>(null);
  const lanRoomBaseUrlRef = useRef<string>('');
  const lanLastSeqRef = useRef<number>(0);
  const pingTimerRef = useRef<number | null>(null);
  const clockOffsetRef = useRef<number>(0);
  const roleRef = useRef<'host' | 'guest'>('guest');
  roleRef.current = role;

  const onRemoteStateRef = useRef(onRemoteState);
  onRemoteStateRef.current = onRemoteState;
  const onSignalRef = useRef(onSignal);
  onSignalRef.current = onSignal;
  const onTunnelRef = useRef(onTunnel);
  onTunnelRef.current = onTunnel;

  // Detect real hardware/OS device name on mount
  useEffect(() => {
    let active = true;
    detectRealMachineName().then((detected) => {
      if (!active) return;
      setDeviceNameState((prev) => {
        if (!prev || prev === 'Đang nhận tên máy...') {
          return detected;
        }
        return prev;
      });
    });
    return () => {
      active = false;
    };
  }, []);

  const setDeviceName = useCallback((name: string) => {
    setDeviceNameState(name);
    try {
      localStorage.setItem(DEVICE_NAME_KEY, name);
    } catch {
      // ignore
    }
  }, []);

  const sendWsPayload = useCallback((payload: Record<string, unknown>): boolean => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
      return true;
    }
    if (lanRoomBaseUrlRef.current) {
      fetch(`${lanRoomBaseUrlRef.current}/sync-room/event`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, clientId }),
      }).catch(() => {});
      return true;
    }
    return false;
  }, [clientId]);

  const leaveRoom = useCallback(() => {
    if (pingTimerRef.current) {
      window.clearInterval(pingTimerRef.current);
      pingTimerRef.current = null;
    }
    if (lanPollTimerRef.current) {
      window.clearInterval(lanPollTimerRef.current);
      lanPollTimerRef.current = null;
    }
    if (wsRef.current) {
      try {
        if (wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: 'sync:leave' }));
        }
        wsRef.current.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }
    if (lanRoomBaseUrlRef.current) {
      fetch(`${lanRoomBaseUrlRef.current}/sync-room/leave`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clientId }),
      }).catch(() => {});
      lanRoomBaseUrlRef.current = '';
      stopNativeLanSyncRoom().catch(() => {});
    }
    setConnected(false);
    setConnecting(false);
    setRoomCode('');
    setPeers([]);
    setSyncModeLabel('');
  }, [clientId]);

  useEffect(() => {
    return () => {
      leaveRoom();
    };
  }, [leaveRoom]);

  const resolveSyncWsUrl = useCallback(async (): Promise<{
    wsUrl: string | null;
    lanHostRoom?: NativeLanSyncRoomInfo;
    discoveredRooms: NativeLanSyncRoomInfo[];
  }> => {
    const manualBase = getServerBaseUrl();
    if (manualBase) {
      const parsed = new URL(manualBase);
      const proto = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
      return {
        wsUrl: `${proto}//${parsed.host}${parsed.pathname.replace(/\/+$/, '')}/ws/sync`,
        discoveredRooms: [],
      };
    }

    if (!isCapacitorNative() && typeof window !== 'undefined') {
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      return {
        wsUrl: `${proto}//${window.location.host}/ws/sync`,
        discoveredRooms: [],
      };
    }

    // On Native APK without manual Server URL: auto-discover Node server or APK host on same Wi-Fi!
    const discovery = await discoverNativeLanSyncRooms(1500);
    setDiscoveredLanRooms(discovery.rooms);

    if (discovery.serverUrls.length > 0) {
      const parsed = new URL(discovery.serverUrls[0]);
      return {
        wsUrl: `ws://${parsed.host}/ws/sync`,
        discoveredRooms: discovery.rooms,
      };
    }

    return {
      wsUrl: null,
      discoveredRooms: discovery.rooms,
    };
  }, []);

  const refreshLanRooms = useCallback(async () => {
    if (isCapacitorNative()) {
      const discovery = await discoverNativeLanSyncRooms(1400);
      setDiscoveredLanRooms(discovery.rooms);
      return discovery.rooms;
    }
    try {
      const res = await fetch(resolveApiUrl('/api/sync/info'));
      if (!res.ok) return [];
      const data = await readJsonResponse<{
        activeRooms?: Array<{ code: string; peerCount: number; hostName: string }>;
      }>(res);
      const list = (data.activeRooms || []).map((r) => ({
        roomCode: r.code,
        hostName: r.hostName,
        hostUrl: window.location.origin,
        peerCount: r.peerCount,
      }));
      setDiscoveredLanRooms(list);
      return list;
    } catch {
      return [];
    }
  }, []);

  const startLanHttpRoomPolling = useCallback(
    (baseUrl: string, cleanCode: string, desiredRole: 'host' | 'guest', cleanName: string) => {
      lanRoomBaseUrlRef.current = baseUrl.replace(/\/+$/, '');
      lanLastSeqRef.current = 0;

      const joinPayload = {
        clientId,
        deviceName: cleanName,
        roomCode: cleanCode,
        role: desiredRole,
      };

      fetch(`${lanRoomBaseUrlRef.current}/sync-room/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(joinPayload),
      })
        .then((r) => r.json())
        .then((data) => {
          setConnecting(false);
          setConnected(true);
          setRoomCode(data.roomCode || cleanCode);
          setRole(data.role || desiredRole);
          setPeers(Array.isArray(data.peers) ? data.peers : []);
          setSyncModeLabel('Wi-Fi LAN trực tiếp (Không cần máy chủ)');
          if (data.state?.track) {
            onRemoteStateRef.current(data.state, 'join_sync', Date.now());
          }
        })
        .catch(() => {
          setConnecting(false);
          setSyncError('Không thể kết nối phòng Wi-Fi trực tiếp.');
        });

      lanPollTimerRef.current = window.setInterval(async () => {
        if (!lanRoomBaseUrlRef.current) return;
        try {
          const res = await fetch(
            `${lanRoomBaseUrlRef.current}/sync-room/poll?clientId=${encodeURIComponent(clientId)}&since=${lanLastSeqRef.current}`
          );
          if (!res.ok) return;
          const data = (await res.json()) as {
            peers?: SyncPeerInfo[];
            events?: Array<{ seq: number; type: string; fromClientId?: string; payload: Record<string, unknown> }>;
          };
          if (Array.isArray(data.peers)) {
            setPeers(data.peers);
          }
          if (Array.isArray(data.events)) {
            for (const ev of data.events) {
              lanLastSeqRef.current = Math.max(lanLastSeqRef.current, ev.seq);
              if (ev.fromClientId === clientId) continue;
              if (ev.type === 'sync:state' && ev.payload?.state) {
                onRemoteStateRef.current(
                  ev.payload.state as RoomPlaybackState,
                  String(ev.payload.action || 'play'),
                  Number(ev.payload.serverTime) || Date.now()
                );
              } else if (ev.type === 'sync:signal' && ev.payload?.toClientId === clientId) {
                onSignalRef.current?.(
                  String(ev.fromClientId || ''),
                  String(ev.payload.signalType || ''),
                  ev.payload.data
                );
              } else if (ev.type === 'sync:p2p_tunnel' && ev.payload?.toClientId === clientId) {
                onTunnelRef.current?.(String(ev.fromClientId || ''), ev.payload.payload);
              }
            }
          }
        } catch {
          // retry next tick
        }
      }, 320);
    },
    [clientId]
  );

  const joinRoom = useCallback(
    async (targetCode: string, desiredRole: 'host' | 'guest' = 'guest') => {
      const cleanCode = targetCode
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, '')
        .slice(0, 8);
      if (!cleanCode) {
        setSyncError('Vui lòng nhập mã phòng (ví dụ: TNHAC1).');
        return;
      }

      leaveRoom();
      setSyncError('');
      setConnecting(true);

      const cleanName =
        deviceName && deviceName !== 'Đang nhận tên máy...'
          ? deviceName
          : await detectRealMachineName();
      if (cleanName !== deviceName) setDeviceName(cleanName);

      const { wsUrl, discoveredRooms } = await resolveSyncWsUrl();

      // If Capacitor APK has no Node server URL, use built-in APK Wi-Fi LAN Sync room!
      if (!wsUrl) {
        if (desiredRole === 'host') {
          const started = await startNativeLanSyncRoom({
            roomCode: cleanCode,
            hostName: cleanName,
            clientId,
          });
          if (started?.ok && started.hostUrl) {
            startLanHttpRoomPolling(started.hostUrl, cleanCode, 'host', cleanName);
            return;
          }
        } else {
          const matched =
            discoveredRooms.find((r) => r.roomCode === cleanCode) || discoveredRooms[0];
          if (matched?.hostUrl) {
            startLanHttpRoomPolling(matched.hostUrl, matched.roomCode, 'guest', cleanName);
            return;
          }
        }

        setConnecting(false);
        setSyncError(
          desiredRole === 'guest'
            ? `Chưa tìm thấy phòng "${cleanCode}" trên cùng Wi-Fi. Hãy đảm bảo máy phát đã mở phòng này trước.`
            : 'Không thể khởi tạo phòng Wi-Fi LAN trên thiết bị.'
        );
        return;
      }

      try {
        const ws = new WebSocket(wsUrl);
        wsRef.current = ws;

        ws.onopen = () => {
          ws.send(
            JSON.stringify({
              type: 'sync:join',
              roomCode: cleanCode,
              clientId,
              deviceName: cleanName,
              role: desiredRole,
            })
          );
          ws.send(JSON.stringify({ type: 'sync:ping', clientTime: Date.now() }));
          pingTimerRef.current = window.setInterval(() => {
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ type: 'sync:ping', clientTime: Date.now() }));
            }
          }, 4000);
        };

        ws.onmessage = (ev) => {
          let msg: Record<string, unknown>;
          try {
            msg = JSON.parse(String(ev.data)) as Record<string, unknown>;
          } catch {
            return;
          }

          const type = String(msg.type || '');
          if (type === 'sync:pong') {
            const clientSent = Number(msg.clientTime) || Date.now();
            const serverTime = Number(msg.serverTime) || Date.now();
            const now = Date.now();
            const rtt = Math.max(0, now - clientSent);
            const offset = serverTime + rtt / 2 - now;
            setRttMs(Math.round(rtt));
            setClockOffsetMs(Math.round(offset));
            clockOffsetRef.current = offset;
            return;
          }

          if (type === 'sync:joined') {
            setConnecting(false);
            setConnected(true);
            setRoomCode(String(msg.roomCode || cleanCode));
            setRole(msg.role === 'host' ? 'host' : 'guest');
            setPeers(Array.isArray(msg.peers) ? (msg.peers as SyncPeerInfo[]) : []);
            setSyncModeLabel('Cùng phòng Wi-Fi / WebSocket');
            const initialState = msg.state as RoomPlaybackState | undefined;
            if (initialState?.track) {
              onRemoteStateRef.current(initialState, 'join_sync', Number(msg.serverTime) || Date.now());
            }
            return;
          }

          if (type === 'sync:peers') {
            setPeers(Array.isArray(msg.peers) ? (msg.peers as SyncPeerInfo[]) : []);
            return;
          }

          if (type === 'sync:state' && msg.state) {
            onRemoteStateRef.current(
              msg.state as RoomPlaybackState,
              String(msg.action || 'play'),
              Number(msg.serverTime) || Date.now()
            );
            return;
          }

          if (type === 'sync:signal') {
            onSignalRef.current?.(
              String(msg.fromClientId || ''),
              String(msg.signalType || ''),
              msg.data
            );
            return;
          }

          if (type === 'sync:p2p_tunnel') {
            onTunnelRef.current?.(String(msg.fromClientId || ''), msg.payload);
          }
        };

        ws.onerror = () => {
          setConnecting(false);
          setSyncError('Không thể kết nối máy chủ đồng bộ phòng nghe chung.');
        };

        ws.onclose = () => {
          setConnected(false);
          setConnecting(false);
          if (pingTimerRef.current) {
            window.clearInterval(pingTimerRef.current);
            pingTimerRef.current = null;
          }
        };
      } catch {
        setConnecting(false);
        setSyncError('Lỗi khởi tạo kết nối đồng bộ phòng.');
      }
    },
    [
      clientId,
      deviceName,
      leaveRoom,
      resolveSyncWsUrl,
      setDeviceName,
      startLanHttpRoomPolling,
    ]
  );

  const broadcastCommand = useCallback(
    async (
      action: 'play' | 'pause' | 'seek' | 'time_sync',
      params: { track?: Track | null; currentTime: number; isPlaying: boolean }
    ) => {
      if (!connected) return;
      let outgoingTrack = params.track;
      if (outgoingTrack && outgoingTrack.source === 'offline') {
        let lanStreamUrl = outgoingTrack.lanStreamUrl;
        let lanCoverUrl = outgoingTrack.lanCoverUrl;
        if (!lanStreamUrl && isCapacitorNative()) {
          const info = await getNativeServerInfo();
          if (info?.lanBaseUrl) {
            lanStreamUrl = toLanProxyUrl(outgoingTrack.localObjectUrl, info.lanBaseUrl);
            lanCoverUrl = toLanProxyUrl(outgoingTrack.coverUrl, info.lanBaseUrl);
          }
        }
        outgoingTrack = {
          ...outgoingTrack,
          localObjectUrl: undefined,
          fallbackObjectUrl: undefined,
          coverUrl: outgoingTrack.coverUrl?.startsWith('blob:') ? undefined : outgoingTrack.coverUrl,
          lanStreamUrl,
          lanCoverUrl,
          hostClientId: clientId,
        };
      }

      sendWsPayload({
        type: 'sync:command',
        action,
        track: outgoingTrack,
        currentTime: params.currentTime,
        isPlaying: params.isPlaying,
      });
    },
    [clientId, connected, sendWsPayload]
  );

  const sendSignal = useCallback(
    (toClientId: string, signalType: string, data: unknown) => {
      sendWsPayload({
        type: 'sync:signal',
        toClientId,
        signalType,
        data,
      });
    },
    [sendWsPayload]
  );

  const sendTunnel = useCallback(
    (toClientId: string, payload: unknown): boolean => {
      return sendWsPayload({
        type: 'sync:p2p_tunnel',
        toClientId,
        payload,
      });
    },
    [sendWsPayload]
  );

  const getEstimatedServerNow = useCallback(() => {
    return Date.now() + clockOffsetRef.current;
  }, []);

  return {
    clientId,
    deviceName,
    setDeviceName,
    roomCode,
    connected,
    connecting,
    role,
    peers,
    rttMs,
    clockOffsetMs,
    syncError,
    syncModeLabel,
    discoveredLanRooms,
    refreshLanRooms,
    joinRoom,
    leaveRoom,
    broadcastCommand,
    sendSignal,
    sendTunnel,
    getEstimatedServerNow,
  };
}
