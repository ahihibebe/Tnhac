import dgram from 'node:dgram';
import type { Server as HttpServer } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import type { Track } from '../src/types/music.ts';
import { getLanIpv4Addresses } from './dlna.ts';

interface RoomPeer {
  clientId: string;
  deviceName: string;
  role: 'host' | 'guest';
  ws: WebSocket;
  joinedAt: number;
}

interface RoomPlaybackState {
  track: Track | null;
  currentTime: number;
  isPlaying: boolean;
  updatedAt: number;
  hostClientId?: string;
}

interface SyncRoom {
  code: string;
  peers: Map<string, RoomPeer>;
  state: RoomPlaybackState;
}

const rooms = new Map<string, SyncRoom>();
const DISCOVERY_PORT = 38471;

function normalizeRoomCode(raw?: string): string {
  const clean = String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 12);
  return clean || 'NGHECHUNG';
}

function sendWsJson(ws: WebSocket, data: Record<string, unknown>): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(data));
  }
}

function serializePeers(room: SyncRoom) {
  return Array.from(room.peers.values()).map((p) => ({
    clientId: p.clientId,
    deviceName: p.deviceName,
    role: p.role,
    joinedAt: p.joinedAt,
  }));
}

function broadcastToRoom(room: SyncRoom, payload: Record<string, unknown>, excludeClientId?: string): void {
  const raw = JSON.stringify(payload);
  for (const peer of room.peers.values()) {
    if (excludeClientId && peer.clientId === excludeClientId) continue;
    if (peer.ws.readyState === WebSocket.OPEN) {
      peer.ws.send(raw);
    }
  }
}

function sanitizeSyncedTrack(rawTrack: unknown, fallbackHostId?: string): Track | null {
  if (!rawTrack || typeof rawTrack !== 'object') return null;
  const t = rawTrack as Partial<Track>;
  if (!t.id || typeof t.id !== 'string') return null;

  return {
    id: t.id,
    title: typeof t.title === 'string' ? t.title : 'Bài hát đang phát',
    artist: typeof t.artist === 'string' ? t.artist : 'TNhac',
    album: typeof t.album === 'string' ? t.album : 'Phòng nghe chung',
    duration: typeof t.duration === 'number' && Number.isFinite(t.duration) ? t.duration : 0,
    format: typeof t.format === 'string' ? t.format : 'AUDIO',
    fileName: typeof t.fileName === 'string' ? t.fileName : `${t.id}.mp3`,
    fileSize: typeof t.fileSize === 'number' ? t.fileSize : 0,
    bitrateKbps: typeof t.bitrateKbps === 'number' ? t.bitrateKbps : undefined,
    sampleRate: typeof t.sampleRate === 'number' ? t.sampleRate : undefined,
    bitDepth: typeof t.bitDepth === 'number' ? t.bitDepth : undefined,
    isLossless: typeof t.isLossless === 'boolean' ? t.isLossless : undefined,
    source: t.source === 'b2' || t.source === 'offline' || t.source === 'local' ? t.source : 'local',
    b2FileId: typeof t.b2FileId === 'string' ? t.b2FileId : undefined,
    b2BucketId: typeof t.b2BucketId === 'string' ? t.b2BucketId : undefined,
    b2BucketName: typeof t.b2BucketName === 'string' ? t.b2BucketName : undefined,
    coverUrl: typeof t.coverUrl === 'string' && !t.coverUrl.startsWith('blob:') ? t.coverUrl : undefined,
    lyrics: typeof t.lyrics === 'string' ? t.lyrics : undefined,
    remoteStreamUrl: typeof t.remoteStreamUrl === 'string' ? t.remoteStreamUrl : undefined,
    lanStreamUrl: typeof t.lanStreamUrl === 'string' ? t.lanStreamUrl : undefined,
    lanCoverUrl: typeof t.lanCoverUrl === 'string' ? t.lanCoverUrl : undefined,
    hostClientId:
      typeof t.hostClientId === 'string'
        ? t.hostClientId
        : t.source === 'offline'
          ? fallbackHostId
          : undefined,
    createdAt: typeof t.createdAt === 'string' ? t.createdAt : new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

export function getActiveSyncRoomsSummary(): Array<{ code: string; peerCount: number; hostName: string }> {
  const list: Array<{ code: string; peerCount: number; hostName: string }> = [];
  for (const room of rooms.values()) {
    if (room.peers.size === 0) continue;
    const host = Array.from(room.peers.values()).find((p) => p.role === 'host') || Array.from(room.peers.values())[0];
    list.push({
      code: room.code,
      peerCount: room.peers.size,
      hostName: host?.deviceName || 'TNhac Server',
    });
  }
  return list;
}

function startLanDiscoveryResponder(httpPort: number): void {
  try {
    const udp = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    udp.on('error', () => {
      // Non-fatal in sandboxed cloud containers
    });
    udp.on('message', (msg, rinfo) => {
      const text = msg.toString('utf8').trim();
      if (!text.startsWith('TNHAC_SYNC_DISCOVER')) return;
      const ips = getLanIpv4Addresses();
      const primaryIp = ips[0];
      if (!primaryIp) return;
      const response = JSON.stringify({
        app: 'TNhac',
        type: 'node-server',
        lanIp: primaryIp,
        port: httpPort,
        serverUrl: `http://${primaryIp}:${httpPort}`,
        rooms: getActiveSyncRoomsSummary(),
      });
      const buf = Buffer.from(response, 'utf8');
      udp.send(buf, 0, buf.length, rinfo.port, rinfo.address);
    });
    udp.bind(DISCOVERY_PORT);
  } catch {
    // Ignore UDP bind errors
  }
}

export function attachSyncWebSocketServer(httpServer: HttpServer, httpPort = 3000): void {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 2 * 1024 * 1024 });

  startLanDiscoveryResponder(httpPort);

  httpServer.on('upgrade', (request, socket, head) => {
    try {
      const url = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
      if (url.pathname !== '/ws/sync') {
        return; // Let Vite HMR or other upgrade handlers run
      }
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    } catch {
      socket.destroy();
    }
  });

  wss.on('connection', (ws: WebSocket) => {
    let joinedRoomCode: string | null = null;
    let joinedClientId: string | null = null;

    const cleanupPeer = () => {
      if (!joinedRoomCode || !joinedClientId) return;
      const room = rooms.get(joinedRoomCode);
      if (!room) return;
      const wasHost = room.peers.get(joinedClientId)?.role === 'host';
      room.peers.delete(joinedClientId);

      if (room.peers.size === 0) {
        rooms.delete(joinedRoomCode);
      } else {
        if (wasHost) {
          const nextHost = room.peers.values().next().value;
          if (nextHost) {
            nextHost.role = 'host';
            room.state.hostClientId = nextHost.clientId;
          }
        }
        broadcastToRoom(room, {
          type: 'sync:peers',
          roomCode: room.code,
          peers: serializePeers(room),
        });
      }

      joinedRoomCode = null;
      joinedClientId = null;
    };

    ws.on('message', (rawData) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(rawData.toString('utf8')) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = String(msg.type || '');

      if (type === 'sync:ping') {
        sendWsJson(ws, {
          type: 'sync:pong',
          clientTime: msg.clientTime,
          serverTime: Date.now(),
        });
        return;
      }

      if (type === 'sync:join') {
        cleanupPeer();
        const code = normalizeRoomCode(typeof msg.roomCode === 'string' ? msg.roomCode : '');
        const clientId =
          typeof msg.clientId === 'string' && msg.clientId.trim()
            ? msg.clientId.trim().slice(0, 64)
            : `peer-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        const deviceName =
          typeof msg.deviceName === 'string' && msg.deviceName.trim()
            ? msg.deviceName.trim().slice(0, 64)
            : 'Thiết bị TNhac';

        const requestedRole = msg.role === 'host' ? 'host' : 'guest';
        let room = rooms.get(code);
        if (!room) {
          if (requestedRole === 'guest' && code !== 'NGHECHUNG') {
            sendWsJson(ws, {
              type: 'sync:error',
              code: 'ROOM_NOT_FOUND',
              roomCode: code,
              message: `Không tìm thấy phòng "${code}" đang mở. Hãy kiểm tra lại mã hoặc bấm "Tạo phòng mới".`,
            });
            return;
          }
          room = {
            code,
            peers: new Map(),
            state: {
              track: null,
              currentTime: 0,
              isPlaying: false,
              updatedAt: Date.now(),
            },
          };
          rooms.set(code, room);
        }

        const hasHost = Array.from(room.peers.values()).some((p) => p.role === 'host');
        let assignedRole: 'host' | 'guest' = 'guest';
        if (room.peers.size === 0 || requestedRole === 'host' || !hasHost) {
          assignedRole = 'host';
          if (requestedRole === 'host') {
            for (const existing of room.peers.values()) {
              existing.role = 'guest';
            }
          }
        }

        const peer: RoomPeer = {
          clientId,
          deviceName,
          role: assignedRole,
          ws,
          joinedAt: Date.now(),
        };
        room.peers.set(clientId, peer);
        if (assignedRole === 'host') {
          room.state.hostClientId = clientId;
        }
        joinedRoomCode = code;
        joinedClientId = clientId;

        sendWsJson(ws, {
          type: 'sync:joined',
          roomCode: room.code,
          clientId,
          role: assignedRole,
          serverTime: Date.now(),
          peers: serializePeers(room),
          state: room.state,
        });

        broadcastToRoom(
          room,
          {
            type: 'sync:peers',
            roomCode: room.code,
            peers: serializePeers(room),
          },
          clientId
        );
        return;
      }

      if (type === 'sync:leave') {
        cleanupPeer();
        return;
      }

      if (!joinedRoomCode || !joinedClientId) return;
      const room = rooms.get(joinedRoomCode);
      if (!room) return;

      if (type === 'sync:command') {
        const action = String(msg.action || '');
        const currentTime =
          typeof msg.currentTime === 'number' && Number.isFinite(msg.currentTime)
            ? Math.max(0, msg.currentTime)
            : room.state.currentTime;
        const isPlaying =
          typeof msg.isPlaying === 'boolean' ? msg.isPlaying : action === 'play' ? true : action === 'pause' ? false : room.state.isPlaying;

        const nextTrack =
          msg.track !== undefined
            ? sanitizeSyncedTrack(msg.track, joinedClientId)
            : room.state.track;

        room.state = {
          track: nextTrack,
          currentTime,
          isPlaying,
          updatedAt: Date.now(),
          hostClientId: joinedClientId,
        };

        broadcastToRoom(
          room,
          {
            type: 'sync:state',
            roomCode: room.code,
            action,
            fromClientId: joinedClientId,
            serverTime: Date.now(),
            state: room.state,
          },
          joinedClientId
        );
        return;
      }

      if (type === 'sync:signal') {
        const toClientId = typeof msg.toClientId === 'string' ? msg.toClientId : '';
        if (!toClientId) return;
        const target = room.peers.get(toClientId);
        if (!target) return;
        sendWsJson(target.ws, {
          type: 'sync:signal',
          roomCode: room.code,
          fromClientId: joinedClientId,
          signalType: msg.signalType,
          data: msg.data,
        });
        return;
      }

      // Ephemeral in-memory P2P chunk bridge fallback (ZERO disk storage)
      if (type === 'sync:p2p_tunnel') {
        const toClientId = typeof msg.toClientId === 'string' ? msg.toClientId : '';
        if (!toClientId) return;
        const target = room.peers.get(toClientId);
        if (!target) return;
        sendWsJson(target.ws, {
          type: 'sync:p2p_tunnel',
          roomCode: room.code,
          fromClientId: joinedClientId,
          payload: msg.payload,
        });
      }
    });

    ws.on('close', cleanupPeer);
    ws.on('error', cleanupPeer);
  });
}
