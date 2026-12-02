import type { Server as HttpServer } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';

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

interface ConnectedPeer {
  ws: WebSocket;
  clientId: string;
  deviceName: string;
  roomId: string | null;
  joinedAt: number;
}

interface RoomRecord {
  roomId: string;
  trackId: string | null;
  trackMeta: SyncTrackMeta | null;
  isPlaying: boolean;
  positionSec: number;
  updatedAtMs: number;
  updatedByClientId: string | null;
  peers: Map<string, ConnectedPeer>;
}

const rooms = new Map<string, RoomRecord>();

export function normalizeSyncRoomId(raw?: string): string {
  const cleaned = (raw || 'TNHAC')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 24);
  return cleaned || 'TNHAC';
}

function sanitizeDeviceName(raw?: string): string {
  const cleaned = (raw || '').trim().slice(0, 40);
  return cleaned || 'Thiết bị TNhac';
}

function getOrCreateRoom(roomId: string): RoomRecord {
  let room = rooms.get(roomId);
  if (!room) {
    room = {
      roomId,
      trackId: null,
      trackMeta: null,
      isPlaying: false,
      positionSec: 0,
      updatedAtMs: Date.now(),
      updatedByClientId: null,
      peers: new Map(),
    };
    rooms.set(roomId, room);
  }
  return room;
}

function serializeRoom(room: RoomRecord): SyncRoomState {
  return {
    roomId: room.roomId,
    trackId: room.trackId,
    trackMeta: room.trackMeta,
    isPlaying: room.isPlaying,
    positionSec: room.positionSec,
    updatedAtMs: room.updatedAtMs,
    updatedByClientId: room.updatedByClientId,
    clients: Array.from(room.peers.values()).map((p) => ({
      clientId: p.clientId,
      deviceName: p.deviceName,
      joinedAt: p.joinedAt,
    })),
  };
}

function sendJson(ws: WebSocket, payload: unknown): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastRoomState(room: RoomRecord, eventType = 'sync:state'): void {
  const state = serializeRoom(room);
  const msg = JSON.stringify({
    type: eventType,
    serverNowMs: Date.now(),
    state,
  });
  for (const peer of room.peers.values()) {
    if (peer.ws.readyState === WebSocket.OPEN) {
      peer.ws.send(msg);
    }
  }
}

function removePeerFromCurrentRoom(peer: ConnectedPeer): void {
  if (!peer.roomId) return;
  const room = rooms.get(peer.roomId);
  peer.roomId = null;
  if (!room) return;
  room.peers.delete(peer.clientId);
  if (room.peers.size === 0) {
    rooms.delete(room.roomId);
    return;
  }
  broadcastRoomState(room);
}

function normalizeTrackMeta(meta: SyncTrackMeta, senderClientId: string): SyncTrackMeta {
  if (meta.source === 'offline' && !meta.hostClientId) {
    return { ...meta, hostClientId: senderClientId };
  }
  return meta;
}

export function attachSyncWebSocketServer(httpServer: HttpServer): WebSocketServer {
  const wss = new WebSocketServer({
    server: httpServer,
    path: '/ws/sync',
  });

  wss.on('connection', (ws) => {
    const peer: ConnectedPeer = {
      ws,
      clientId: '',
      deviceName: 'Thiết bị TNhac',
      roomId: null,
      joinedAt: Date.now(),
    };

    ws.on('message', (rawData) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(rawData.toString('utf8')) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = typeof msg.type === 'string' ? msg.type : '';

      if (type === 'sync:ping') {
        sendJson(ws, {
          type: 'sync:pong',
          t0: typeof msg.t0 === 'number' ? msg.t0 : Date.now(),
          serverNowMs: Date.now(),
        });
        return;
      }

      if (type === 'sync:join') {
        const nextRoomId = normalizeSyncRoomId(
          typeof msg.roomId === 'string' ? msg.roomId : 'TNHAC'
        );
        const clientId =
          typeof msg.clientId === 'string' && msg.clientId.trim()
            ? msg.clientId.trim().slice(0, 64)
            : `dev-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        const deviceName = sanitizeDeviceName(
          typeof msg.deviceName === 'string' ? msg.deviceName : undefined
        );

        if (peer.roomId && peer.roomId !== nextRoomId) {
          removePeerFromCurrentRoom(peer);
        }

        peer.clientId = clientId;
        peer.deviceName = deviceName;
        peer.roomId = nextRoomId;
        peer.joinedAt = Date.now();

        const room = getOrCreateRoom(nextRoomId);
        room.peers.set(clientId, peer);

        // If joining an empty room with initial track state from caller, seed it cleanly
        if (
          room.peers.size === 1 &&
          !room.trackId &&
          typeof msg.initialTrackId === 'string' &&
          msg.initialTrackId
        ) {
          room.trackId = msg.initialTrackId;
          room.trackMeta =
            msg.initialTrackMeta && typeof msg.initialTrackMeta === 'object'
              ? normalizeTrackMeta(msg.initialTrackMeta as SyncTrackMeta, clientId)
              : null;
          room.positionSec =
            typeof msg.initialPositionSec === 'number' && Number.isFinite(msg.initialPositionSec)
              ? Math.max(0, msg.initialPositionSec)
              : 0;
          room.isPlaying = Boolean(msg.initialIsPlaying);
          room.updatedAtMs = Date.now();
          room.updatedByClientId = clientId;
        }

        broadcastRoomState(room);
        return;
      }

      if (type === 'sync:leave') {
        removePeerFromCurrentRoom(peer);
        sendJson(ws, { type: 'sync:left' });
        return;
      }

      // Lightweight P2P WebRTC signaling relay (no audio data passes through server)
      if (type === 'sync:signal') {
        if (!peer.roomId) return;
        const room = rooms.get(peer.roomId);
        if (!room) return;
        const toClientId = typeof msg.toClientId === 'string' ? msg.toClientId.trim() : '';
        const signalType = typeof msg.signalType === 'string' ? msg.signalType : '';
        if (!toClientId || !signalType) return;
        const targetPeer = room.peers.get(toClientId);
        if (!targetPeer) return;
        sendJson(targetPeer.ws, {
          type: 'sync:signal',
          fromClientId: peer.clientId,
          signalType,
          payload: msg.payload ?? null,
        });
        return;
      }

      if (type === 'sync:command') {
        if (!peer.roomId) return;
        const room = rooms.get(peer.roomId);
        if (!room) return;

        const action = typeof msg.action === 'string' ? msg.action : '';
        const now = Date.now();

        if (action === 'track') {
          const trackId = typeof msg.trackId === 'string' ? msg.trackId : null;
          if (!trackId) return;
          room.trackId = trackId;
          room.trackMeta =
            msg.trackMeta && typeof msg.trackMeta === 'object'
              ? normalizeTrackMeta(msg.trackMeta as SyncTrackMeta, peer.clientId)
              : room.trackMeta;
          room.positionSec =
            typeof msg.positionSec === 'number' && Number.isFinite(msg.positionSec)
              ? Math.max(0, msg.positionSec)
              : 0;
          room.isPlaying = msg.isPlaying !== undefined ? Boolean(msg.isPlaying) : true;
          room.updatedAtMs = now;
          room.updatedByClientId = peer.clientId;
          broadcastRoomState(room);
        } else if (action === 'play') {
          const incomingTrackId = typeof msg.trackId === 'string' && msg.trackId ? msg.trackId : null;
          if (incomingTrackId) {
            room.trackId = incomingTrackId;
          }
          if (msg.trackMeta && typeof msg.trackMeta === 'object') {
            const incomingMeta = msg.trackMeta as SyncTrackMeta;
            const sameOfflineTrack =
              room.trackId === incomingMeta.id && room.trackMeta?.source === 'offline';
            const mergedMeta: SyncTrackMeta =
              sameOfflineTrack && !incomingMeta.hostClientId && room.trackMeta?.hostClientId
                ? {
                    ...incomingMeta,
                    hostClientId: room.trackMeta.hostClientId,
                    lanStreamUrl: incomingMeta.lanStreamUrl || room.trackMeta.lanStreamUrl,
                    lanCoverUrl: incomingMeta.lanCoverUrl || room.trackMeta.lanCoverUrl,
                  }
                : normalizeTrackMeta(incomingMeta, peer.clientId);
            room.trackMeta = mergedMeta;
          }
          room.positionSec =
            typeof msg.positionSec === 'number' && Number.isFinite(msg.positionSec)
              ? Math.max(0, msg.positionSec)
              : room.positionSec;
          room.isPlaying = true;
          room.updatedAtMs = now;
          room.updatedByClientId = peer.clientId;
          broadcastRoomState(room);
        } else if (action === 'pause') {
          room.positionSec =
            typeof msg.positionSec === 'number' && Number.isFinite(msg.positionSec)
              ? Math.max(0, msg.positionSec)
              : room.positionSec;
          room.isPlaying = false;
          room.updatedAtMs = now;
          room.updatedByClientId = peer.clientId;
          broadcastRoomState(room);
        } else if (action === 'seek') {
          room.positionSec =
            typeof msg.positionSec === 'number' && Number.isFinite(msg.positionSec)
              ? Math.max(0, msg.positionSec)
              : room.positionSec;
          room.updatedAtMs = now;
          room.updatedByClientId = peer.clientId;
          broadcastRoomState(room);
        }
      }
    });

    ws.on('close', () => {
      removePeerFromCurrentRoom(peer);
    });

    ws.on('error', () => {
      removePeerFromCurrentRoom(peer);
    });
  });

  return wss;
}
