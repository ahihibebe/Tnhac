import { useCallback, useEffect, useRef, useState } from 'react';
import type { Track } from '../types/music';
import { getOfflineTrackBlob } from '../utils/offlineScanner';

const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
];

const CHUNK_SIZE_WEBRTC = 32768; // 32 KB
const CHUNK_SIZE_TUNNEL = 49152; // 48 KB raw -> ~64 KB base64
const HIGH_WATER_MARK = 262144; // 256 KB
const LOW_WATER_MARK = 65536; // 64 KB

export type P2pTransferStatus =
  | 'idle'
  | 'connecting'
  | 'transferring'
  | 'ready'
  | 'error';

interface TunnelPayload {
  kind: 'req' | 'meta' | 'chunk' | 'eof' | 'err';
  transferId: string;
  trackId?: string;
  mimeType?: string;
  fileName?: string;
  totalBytes?: number;
  seq?: number;
  b64?: string;
  message?: string;
}

interface UseWifiP2pAudioOptions {
  offlineTracks: Track[];
  sendSignal: (toClientId: string, signalType: string, data: unknown) => void;
  sendTunnel?: (toClientId: string, payload: TunnelPayload) => boolean;
}

export function normalizeAudioMimeType(rawMime: string | undefined, fileName: string): string {
  const clean = (rawMime || '').split(';')[0].trim().toLowerCase();
  if (clean === 'audio/mp3') return 'audio/mpeg';
  if (clean === 'audio/x-wav' || clean === 'audio/wave') return 'audio/wav';
  if (clean === 'audio/x-m4a' || clean === 'audio/mp4a-latm') return 'audio/mp4';
  if (clean === 'audio/x-flac') return 'audio/flac';
  if (clean && clean.startsWith('audio/') && clean !== 'audio/x-unknown') {
    return clean;
  }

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

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(binary);
}

function base64ToUint8(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function waitForBufferedAmountLow(dc: RTCDataChannel, threshold: number): Promise<void> {
  if (dc.readyState !== 'open' || dc.bufferedAmount <= threshold) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      dc.removeEventListener('bufferedamountlow', onLow);
      dc.removeEventListener('close', finish);
      clearInterval(pollTimer);
      resolve();
    };
    const onLow = () => {
      if (dc.bufferedAmount <= threshold) finish();
    };
    try {
      dc.bufferedAmountLowThreshold = threshold;
    } catch {
      // ignore
    }
    dc.addEventListener('bufferedamountlow', onLow);
    dc.addEventListener('close', finish);
    const pollTimer = window.setInterval(() => {
      if (dc.readyState !== 'open' || dc.bufferedAmount <= threshold) {
        finish();
      }
    }, 25);
  });
}

async function probeLanHttpAudioUrl(url: string): Promise<boolean> {
  try {
    if (
      typeof window !== 'undefined' &&
      window.location.protocol === 'https:' &&
      url.startsWith('http://')
    ) {
      return false;
    }
    const res = await fetch(url, {
      method: 'HEAD',
      signal: AbortSignal.timeout(1300),
    });
    if (!res.ok) return false;
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    return ct.startsWith('audio/') || ct.includes('mpeg') || ct.includes('flac') || ct.includes('mp4');
  } catch {
    return false;
  }
}

export function useWifiP2pAudio({ offlineTracks, sendSignal, sendTunnel }: UseWifiP2pAudioOptions) {
  const [p2pStatus, setP2pStatus] = useState<P2pTransferStatus>('idle');
  const [p2pProgress, setP2pProgress] = useState<number>(0);
  const [p2pMessage, setP2pMessage] = useState<string>('');
  const [p2pTransport, setP2pTransport] = useState<'none' | 'lan-http' | 'webrtc' | 'ws-tunnel'>('none');

  const offlineTracksRef = useRef<Track[]>(offlineTracks);
  offlineTracksRef.current = offlineTracks;

  const sendSignalRef = useRef(sendSignal);
  sendSignalRef.current = sendSignal;

  const sendTunnelRef = useRef(sendTunnel);
  sendTunnelRef.current = sendTunnel;

  // Cache received object URLs keyed by `${hostClientId}:${trackId}`
  const blobCacheRef = useRef<Map<string, string>>(new Map());
  // Active WebRTC connections keyed by `${peerId}:${trackId}` or peer session
  const senderSessionsRef = useRef<Map<string, { pc: RTCPeerConnection; aborted: boolean }>>(new Map());
  const receiverPendingRef = useRef<
    Map<
      string,
      {
        pc: RTCPeerConnection;
        resolve: (url: string) => void;
        reject: (err: Error) => void;
        settled: boolean;
      }
    >
  >(new Map());

  // Ephemeral in-memory tunnel receivers
  const tunnelReceiversRef = useRef<
    Map<
      string,
      {
        mimeType: string;
        totalBytes: number;
        receivedBytes: number;
        chunks: Uint8Array[];
        resolve: (url: string) => void;
        reject: (err: Error) => void;
        timer: number;
      }
    >
  >(new Map());

  const cacheBlobUrl = useCallback((cacheKey: string, url: string) => {
    const cache = blobCacheRef.current;
    const prev = cache.get(cacheKey);
    if (prev && prev !== url && prev.startsWith('blob:')) {
      URL.revokeObjectURL(prev);
    }
    cache.delete(cacheKey);
    cache.set(cacheKey, url);
    while (cache.size > 2) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey === undefined) break;
      const oldestUrl = cache.get(oldestKey);
      cache.delete(oldestKey);
      if (oldestUrl && oldestUrl.startsWith('blob:')) {
        URL.revokeObjectURL(oldestUrl);
      }
    }
  }, []);

  useEffect(() => {
    const blobCache = blobCacheRef.current;
    const senderSessions = senderSessionsRef.current;
    const receiverPending = receiverPendingRef.current;
    const tunnelReceivers = tunnelReceiversRef.current;
    return () => {
      blobCache.forEach((url) => {
        if (url.startsWith('blob:')) URL.revokeObjectURL(url);
      });
      blobCache.clear();
      senderSessions.forEach((s) => {
        s.aborted = true;
        try {
          s.pc.close();
        } catch {
          // ignore
        }
      });
      senderSessions.clear();
      receiverPending.forEach((r) => {
        r.settled = true;
        try {
          r.pc.close();
        } catch {
          // ignore
        }
      });
      receiverPending.clear();
      tunnelReceivers.forEach((t) => window.clearTimeout(t.timer));
      tunnelReceivers.clear();
    };
  }, []);

  const abortTunnelTransfer = useCallback((transferId: string, errMsg: string) => {
    const rec = tunnelReceiversRef.current.get(transferId);
    if (!rec) return;
    window.clearTimeout(rec.timer);
    tunnelReceiversRef.current.delete(transferId);
    rec.reject(new Error(errMsg));
  }, []);

  // Host side: stream offline blob over WebRTC DataChannel
  const streamTrackOverDataChannel = useCallback(
    async (dc: RTCDataChannel, track: Track, session: { aborted: boolean }) => {
      try {
        const blob = await getOfflineTrackBlob(track);
        if (!blob) {
          dc.send(JSON.stringify({ type: 'error', message: 'Máy phát không tìm thấy tệp nhạc offline.' }));
          return;
        }
        const mimeType = normalizeAudioMimeType(blob.type, track.fileName);
        dc.send(
          JSON.stringify({
            type: 'meta',
            trackId: track.id,
            mimeType,
            fileName: track.fileName,
            totalBytes: blob.size,
          })
        );

        const buf = new Uint8Array(await blob.arrayBuffer());
        for (let offset = 0; offset < buf.byteLength; offset += CHUNK_SIZE_WEBRTC) {
          if (session.aborted || dc.readyState !== 'open') return;
          while (!session.aborted && dc.readyState === 'open' && dc.bufferedAmount > HIGH_WATER_MARK) {
            await waitForBufferedAmountLow(dc, LOW_WATER_MARK);
          }
          if (session.aborted || dc.readyState !== 'open') return;
          const slice = buf.slice(offset, Math.min(buf.byteLength, offset + CHUNK_SIZE_WEBRTC));
          dc.send(slice);
        }

        if (!session.aborted && dc.readyState === 'open') {
          await waitForBufferedAmountLow(dc, 0);
          dc.send(JSON.stringify({ type: 'eof', trackId: track.id }));
        }
      } catch (err) {
        if (dc.readyState === 'open') {
          dc.send(
            JSON.stringify({
              type: 'error',
              message: err instanceof Error ? err.message : 'Lỗi truyền P2P.',
            })
          );
        }
      }
    },
    []
  );

  // Host side: stream offline blob via ephemeral in-memory WS tunnel (fallback when WebRTC .local is blocked)
  const streamTrackOverTunnel = useCallback(async (fromClientId: string, transferId: string, trackId: string) => {
    const send = sendTunnelRef.current;
    if (!send) return;
    const track = offlineTracksRef.current.find((t) => t.id === trackId);
    if (!track) {
      send(fromClientId, {
        kind: 'err',
        transferId,
        message: 'Máy chủ phòng không có bài hát offline này.',
      });
      return;
    }

    const blob = await getOfflineTrackBlob(track);
    if (!blob) {
      send(fromClientId, {
        kind: 'err',
        transferId,
        message: 'Không thể đọc tệp nhạc offline trên máy phát.',
      });
      return;
    }

    const mimeType = normalizeAudioMimeType(blob.type, track.fileName);
    send(fromClientId, {
      kind: 'meta',
      transferId,
      trackId: track.id,
      mimeType,
      fileName: track.fileName,
      totalBytes: blob.size,
    });

    const bytes = new Uint8Array(await blob.arrayBuffer());
    let seq = 0;
    for (let offset = 0; offset < bytes.byteLength; offset += CHUNK_SIZE_TUNNEL) {
      const slice = bytes.subarray(offset, Math.min(bytes.byteLength, offset + CHUNK_SIZE_TUNNEL));
      const ok = send(fromClientId, {
        kind: 'chunk',
        transferId,
        seq,
        b64: uint8ToBase64(slice),
      });
      if (!ok) return;
      seq += 1;
      if (seq % 6 === 0) {
        await new Promise((r) => setTimeout(r, 8));
      }
    }

    send(fromClientId, {
      kind: 'eof',
      transferId,
      trackId: track.id,
    });
  }, []);

  const handleTunnelMessage = useCallback(
    (fromClientId: string, rawPayload: unknown) => {
      if (!rawPayload || typeof rawPayload !== 'object') return;
      const msg = rawPayload as TunnelPayload;
      if (msg.kind === 'req' && msg.trackId && msg.transferId) {
        streamTrackOverTunnel(fromClientId, msg.transferId, msg.trackId);
        return;
      }

      const rec = tunnelReceiversRef.current.get(msg.transferId);
      if (!rec) return;

      if (msg.kind === 'meta') {
        rec.mimeType = normalizeAudioMimeType(msg.mimeType, msg.fileName || 'track.mp3');
        rec.totalBytes = Number(msg.totalBytes) || 0;
        setP2pStatus('transferring');
        setP2pTransport('ws-tunnel');
        setP2pMessage('Đang nhận nhạc offline qua cầu nối Wi-Fi nội bộ...');
        return;
      }

      if (msg.kind === 'chunk' && msg.b64) {
        const chunkBytes = base64ToUint8(msg.b64);
        rec.chunks.push(chunkBytes);
        rec.receivedBytes += chunkBytes.byteLength;
        if (rec.totalBytes > 0) {
          setP2pProgress(Math.min(99, Math.round((rec.receivedBytes / rec.totalBytes) * 100)));
        }
        return;
      }

      if (msg.kind === 'eof') {
        window.clearTimeout(rec.timer);
        tunnelReceiversRef.current.delete(msg.transferId);
        const total = rec.chunks.reduce((acc, c) => acc + c.byteLength, 0);
        const merged = new Uint8Array(total);
        let pos = 0;
        for (const c of rec.chunks) {
          merged.set(c, pos);
          pos += c.byteLength;
        }
        const audioBlob = new Blob([merged], { type: rec.mimeType });
        const url = URL.createObjectURL(audioBlob);
        setP2pStatus('ready');
        setP2pProgress(100);
        setP2pMessage('Đã sẵn sàng phát nhạc offline qua Wi-Fi');
        rec.resolve(url);
        return;
      }

      if (msg.kind === 'err') {
        abortTunnelTransfer(msg.transferId, msg.message || 'Lỗi nhận luồng nhạc qua Wi-Fi.');
      }
    },
    [abortTunnelTransfer, streamTrackOverTunnel]
  );

  // Signaling handler for both Host & Guest WebRTC P2P
  const handleSignal = useCallback(
    async (fromClientId: string, signalType: string, data: unknown) => {
      const payload = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>;
      const sessionKey = `${fromClientId}:${String(payload.sessionId || 'default')}`;

      if (signalType === 'request_stream') {
        const trackId = String(payload.trackId || '');
        const track = offlineTracksRef.current.find((t) => t.id === trackId);
        if (!track) return;

        // Clean up older session for this key
        const prev = senderSessionsRef.current.get(sessionKey);
        if (prev) {
          prev.aborted = true;
          try {
            prev.pc.close();
          } catch {
            // ignore
          }
        }

        const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
        const session = { pc, aborted: false };
        senderSessionsRef.current.set(sessionKey, session);

        const dc = pc.createDataChannel('tnhac-audio', { ordered: true });
        dc.binaryType = 'arraybuffer';
        dc.onopen = () => {
          streamTrackOverDataChannel(dc, track, session);
        };

        pc.onicecandidate = (ev) => {
          if (ev.candidate) {
            sendSignalRef.current(fromClientId, 'candidate', {
              sessionId: payload.sessionId,
              candidate: ev.candidate.toJSON(),
            });
          }
        };

        pc.oniceconnectionstatechange = () => {
          if (pc.iceConnectionState === 'failed') {
            try {
              pc.restartIce();
            } catch {
              // ignore
            }
          }
        };

        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);

        // Give ICE gathering brief time (up to 600ms) to embed host-local candidates
        await new Promise<void>((resolve) => {
          if (pc.iceGatheringState === 'complete') {
            resolve();
            return;
          }
          const t = window.setTimeout(resolve, 600);
          pc.addEventListener('icegatheringstatechange', () => {
            if (pc.iceGatheringState === 'complete') {
              window.clearTimeout(t);
              resolve();
            }
          });
        });

        sendSignalRef.current(fromClientId, 'offer', {
          sessionId: payload.sessionId,
          trackId,
          sdp: pc.localDescription,
        });
        return;
      }

      if (signalType === 'offer') {
        const pending = receiverPendingRef.current.get(sessionKey);
        if (!pending) return;
        const { pc } = pending;

        await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp as RTCSessionDescriptionInit));
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        sendSignalRef.current(fromClientId, 'answer', {
          sessionId: payload.sessionId,
          sdp: pc.localDescription,
        });
        return;
      }

      if (signalType === 'answer') {
        const sender = senderSessionsRef.current.get(sessionKey);
        if (!sender) return;
        await sender.pc.setRemoteDescription(new RTCSessionDescription(payload.sdp as RTCSessionDescriptionInit));
        return;
      }

      if (signalType === 'candidate') {
        const candInit = payload.candidate as RTCIceCandidateInit | undefined;
        if (!candInit) return;
        const sender = senderSessionsRef.current.get(sessionKey);
        if (sender && sender.pc.remoteDescription) {
          await sender.pc.addIceCandidate(new RTCIceCandidate(candInit)).catch(() => {});
        }
        const receiver = receiverPendingRef.current.get(sessionKey);
        if (receiver && receiver.pc.remoteDescription) {
          await receiver.pc.addIceCandidate(new RTCIceCandidate(candInit)).catch(() => {});
        }
      }
    },
    [streamTrackOverDataChannel]
  );

  const requestViaTunnel = useCallback(
    (hostClientId: string, track: Track): Promise<string> => {
      return new Promise((resolve, reject) => {
        const send = sendTunnelRef.current;
        if (!send) {
          reject(new Error('Không thể thiết lập cầu nối phát nhạc Wi-Fi với máy chủ phòng.'));
          return;
        }
        const transferId = `tun-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        const timer = window.setTimeout(() => {
          abortTunnelTransfer(transferId, 'Quá thời gian nhận nhạc offline qua Wi-Fi.');
        }, 25000);

        tunnelReceiversRef.current.set(transferId, {
          mimeType: normalizeAudioMimeType(undefined, track.fileName),
          totalBytes: track.fileSize || 0,
          receivedBytes: 0,
          chunks: [],
          resolve,
          reject,
          timer,
        });

        const sent = send(hostClientId, {
          kind: 'req',
          transferId,
          trackId: track.id,
        });
        if (!sent) {
          abortTunnelTransfer(transferId, 'Mất kết nối tới phòng đồng bộ trên Wi-Fi.');
        }
      });
    },
    [abortTunnelTransfer]
  );

  const requestViaWebRtc = useCallback((hostClientId: string, track: Track): Promise<string> => {
    return new Promise((resolve, reject) => {
      const sessionId = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const sessionKey = `${hostClientId}:${sessionId}`;
      const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });

      const chunks: BlobPart[] = [];
      let expectedBytes = track.fileSize || 0;
      let receivedBytes = 0;
      let mimeType = normalizeAudioMimeType(undefined, track.fileName);
      let channelOpened = false;

      const state = {
        pc,
        resolve,
        reject,
        settled: false,
      };
      receiverPendingRef.current.set(sessionKey, state);

      const cleanup = () => {
        window.clearTimeout(openTimer);
        window.clearTimeout(iceStallTimer);
        receiverPendingRef.current.delete(sessionKey);
        try {
          pc.close();
        } catch {
          // ignore
        }
      };

      const fail = (errMsg: string) => {
        if (state.settled) return;
        state.settled = true;
        cleanup();
        reject(new Error(errMsg));
      };

      // If DataChannel does not open within 3.6s (e.g. .local mDNS blocked on Wi-Fi), bail fast to WS tunnel
      const openTimer = window.setTimeout(() => {
        if (!channelOpened) {
          fail('WEBRTC_TIMEOUT');
        }
      }, 3600);

      const iceStallTimer = window.setTimeout(() => {
        if (!channelOpened && (pc.iceConnectionState === 'checking' || pc.iceConnectionState === 'new')) {
          try {
            pc.restartIce();
          } catch {
            // ignore
          }
        }
      }, 1800);

      pc.onicecandidate = (ev) => {
        if (ev.candidate) {
          sendSignalRef.current(hostClientId, 'candidate', {
            sessionId,
            candidate: ev.candidate.toJSON(),
          });
        }
      };

      pc.oniceconnectionstatechange = () => {
        if (!channelOpened && pc.iceConnectionState === 'failed') {
          fail('WEBRTC_ICE_FAILED');
        }
      };

      pc.ondatachannel = (ev) => {
        const dc = ev.channel;
        dc.binaryType = 'arraybuffer';
        dc.onopen = () => {
          channelOpened = true;
          window.clearTimeout(openTimer);
          window.clearTimeout(iceStallTimer);
          setP2pStatus('transferring');
          setP2pTransport('webrtc');
          setP2pMessage('Đang truyền trực tiếp P2P qua Wi-Fi...');
        };

        // Strictly synchronous handler: push ArrayBuffer/Blob without async race before eof
        dc.onmessage = (msgEv) => {
          const payload = msgEv.data;
          if (typeof payload === 'string') {
            try {
              const ctrl = JSON.parse(payload) as {
                type: string;
                mimeType?: string;
                fileName?: string;
                totalBytes?: number;
                message?: string;
              };
              if (ctrl.type === 'meta') {
                mimeType = normalizeAudioMimeType(ctrl.mimeType, ctrl.fileName || track.fileName);
                expectedBytes = Number(ctrl.totalBytes) || expectedBytes;
              } else if (ctrl.type === 'eof') {
                if (state.settled) return;
                state.settled = true;
                const finalBlob = new Blob(chunks, { type: mimeType });
                const blobUrl = URL.createObjectURL(finalBlob);
                setP2pStatus('ready');
                setP2pProgress(100);
                setP2pMessage('Đang phát nhạc offline P2P trực tiếp');
                cleanup();
                resolve(blobUrl);
              } else if (ctrl.type === 'error') {
                fail(ctrl.message || 'Lỗi từ thiết bị phát.');
              }
            } catch {
              // ignore malformed control string
            }
            return;
          }

          if (payload instanceof ArrayBuffer) {
            chunks.push(payload);
            receivedBytes += payload.byteLength;
          } else if (payload instanceof Blob) {
            chunks.push(payload);
            receivedBytes += payload.size;
          }
          if (expectedBytes > 0) {
            setP2pProgress(Math.min(99, Math.round((receivedBytes / expectedBytes) * 100)));
          }
        };

        dc.onerror = () => {
          if (!state.settled) fail('WEBRTC_DC_ERROR');
        };
      };

      sendSignalRef.current(hostClientId, 'request_stream', {
        sessionId,
        trackId: track.id,
      });
    });
  }, []);

  const requestOfflineTrackFromPeer = useCallback(
    async (track: Track, hostClientId: string, skipLanHttp = false): Promise<string> => {
      const cacheKey = `${hostClientId}:${track.id}`;
      const cached = blobCacheRef.current.get(cacheKey);
      if (cached && !skipLanHttp) {
        setP2pStatus('ready');
        setP2pProgress(100);
        return cached;
      }

      setP2pStatus('connecting');
      setP2pProgress(0);
      setP2pMessage('Đang kết nối phát nhạc offline cùng Wi-Fi...');

      // Tier 1: Direct APK LAN HTTP stream (zero-latency seeking)
      if (!skipLanHttp && track.lanStreamUrl) {
        const ok = await probeLanHttpAudioUrl(track.lanStreamUrl);
        if (ok) {
          setP2pStatus('ready');
          setP2pProgress(100);
          setP2pTransport('lan-http');
          setP2pMessage('Đang phát trực tiếp qua Wi-Fi LAN');
          return track.lanStreamUrl;
        }
      }

      // Tier 2: Hardened WebRTC P2P DataChannel
      try {
        const webrtcUrl = await requestViaWebRtc(hostClientId, track);
        cacheBlobUrl(cacheKey, webrtcUrl);
        return webrtcUrl;
      } catch {
        // Tier 3: Seamless ephemeral in-memory Wi-Fi room bridge fallback (no disk upload)
        try {
          setP2pMessage('Đang chuyển sang luồng Wi-Fi ổn định...');
          const tunnelUrl = await requestViaTunnel(hostClientId, track);
          cacheBlobUrl(cacheKey, tunnelUrl);
          return tunnelUrl;
        } catch (tunnelErr) {
          const msg =
            tunnelErr instanceof Error
              ? tunnelErr.message
              : 'Không thể kết nối lấy tệp nhạc offline qua Wi-Fi.';
          setP2pStatus('error');
          setP2pMessage(msg);
          throw new Error(msg);
        }
      }
    },
    [cacheBlobUrl, requestViaTunnel, requestViaWebRtc]
  );

  const resetP2pStatus = useCallback(() => {
    setP2pStatus('idle');
    setP2pProgress(0);
    setP2pMessage('');
    setP2pTransport('none');
  }, []);

  return {
    p2pStatus,
    p2pProgress,
    p2pMessage,
    p2pTransport,
    handleSignal,
    handleTunnelMessage,
    requestOfflineTrackFromPeer,
    resetP2pStatus,
  };
}
