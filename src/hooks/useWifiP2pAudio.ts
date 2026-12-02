import { useCallback, useEffect, useRef, useState } from 'react';
import type { Track } from '../types/music';
import { isCapacitorNative } from '../utils/api';
import { getOfflineTrackBlob } from '../utils/offlineScanner';
import type { SyncSignalMessage } from './useMultiDeviceSync';

const CHUNK_SIZE_BYTES = 16 * 1024;
const HIGH_WATER_MARK_BYTES = 256 * 1024;
const LOW_WATER_MARK_BYTES = 64 * 1024;
const P2P_CONNECT_TIMEOUT_MS = 14000;
const LAN_PROBE_TIMEOUT_MS = 1600;

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
  iceCandidatePoolSize: 2,
};

export interface WifiP2pTransferStatus {
  trackId: string;
  mode: 'sending' | 'receiving';
  progressPct: number;
  via: 'webrtc-p2p' | 'lan-http';
}

export interface RequestTrackP2pResult {
  url: string;
  via: 'lan-http' | 'webrtc-p2p';
}

interface UseWifiP2pAudioOptions {
  joined: boolean;
  clientId: string;
  getLocalOfflineTrack: (trackId: string) => Track | undefined;
  sendSignal: (toClientId: string, signalType: string, payload: unknown) => boolean;
  subscribeSignals: (listener: (msg: SyncSignalMessage) => void) => () => void;
}

interface SenderSession {
  transferId: string;
  pc: RTCPeerConnection;
  dc: RTCDataChannel | null;
  iceQueue: RTCIceCandidateInit[];
  remoteDescSet: boolean;
  aborted: boolean;
}

interface ReceiverSession {
  transferId: string;
  trackId: string;
  hostClientId: string;
  pc: RTCPeerConnection;
  dc: RTCDataChannel;
  iceQueue: RTCIceCandidateInit[];
  remoteDescSet: boolean;
  aborted: boolean;
  timeoutId: number | null;
  resolve: (res: RequestTrackP2pResult | null) => void;
}

function createTransferId(): string {
  try {
    return crypto.randomUUID().replace(/-/g, '').slice(0, 12);
  } catch {
    return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  }
}

function guessAudioMimeType(format?: string, fileName?: string): string {
  const ext = (fileName?.split('.').pop() || format || '').toLowerCase();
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

function normalizeAudioMimeType(rawMime: string | undefined, format?: string, fileName?: string): string {
  const clean = (rawMime || '').split(';')[0].trim().toLowerCase();
  if (clean === 'audio/mp3' || clean === 'audio/x-mp3' || clean === 'audio/x-mpeg' || clean === 'audio/mpeg3') {
    return 'audio/mpeg';
  }
  if (clean === 'audio/x-wav' || clean === 'audio/wave' || clean === 'audio/vnd.wave') {
    return 'audio/wav';
  }
  if (clean === 'audio/x-m4a' || clean === 'audio/m4a' || clean === 'audio/mp4a-latm') {
    return 'audio/mp4';
  }
  if (clean === 'audio/x-aac') {
    return 'audio/aac';
  }
  if (clean === 'audio/x-flac') {
    return 'audio/flac';
  }
  if (clean === 'audio/vorbis' || clean === 'audio/opus') {
    return 'audio/ogg';
  }
  if (clean.startsWith('audio/')) {
    return clean;
  }
  return guessAudioMimeType(format, fileName);
}

async function waitForBufferedAmountBelow(
  dc: RTCDataChannel,
  thresholdBytes: number,
  session: { aborted: boolean },
  maxWaitMs = 15000
): Promise<void> {
  const startedAt = Date.now();
  while (!session.aborted && dc.readyState === 'open' && dc.bufferedAmount > thresholdBytes) {
    if (Date.now() - startedAt > maxWaitMs) break;
    await new Promise<void>((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        dc.removeEventListener('bufferedamountlow', finish);
        dc.removeEventListener('close', finish);
        window.clearTimeout(timer);
        resolve();
      };
      const timer = window.setTimeout(finish, 120);
      dc.addEventListener('bufferedamountlow', finish);
      dc.addEventListener('close', finish);
    });
  }
}

async function probeLanHttpStream(lanStreamUrl: string): Promise<boolean> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), LAN_PROBE_TIMEOUT_MS);
  try {
    const res = await fetch(lanStreamUrl, {
      method: 'GET',
      headers: { Range: 'bytes=0-1' },
      signal: controller.signal,
    });
    const ct = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    const acceptRanges = (res.headers.get('accept-ranges') || '').toLowerCase();
    try {
      await res.body?.cancel();
    } catch {
      // Ignore stream cancel error
    }
    const isAudioResp = ct.startsWith('audio/') || ct === 'application/ogg';
    const supportsSeek = res.status === 206 || acceptRanges === 'bytes';
    return (res.ok || res.status === 206) && isAudioResp && supportsSeek;
  } catch {
    return false;
  } finally {
    window.clearTimeout(timer);
  }
}

export function useWifiP2pAudio({
  joined,
  clientId,
  getLocalOfflineTrack,
  sendSignal,
  subscribeSignals,
}: UseWifiP2pAudioOptions) {
  const [transferStatus, setTransferStatus] = useState<WifiP2pTransferStatus | null>(null);
  const [p2pError, setP2pError] = useState('');

  const receivedCacheRef = useRef<Map<string, { blobUrl: string; mimeType: string }>>(new Map());
  const inFlightRequestsRef = useRef<Map<string, Promise<RequestTrackP2pResult | null>>>(new Map());
  const senderSessionsRef = useRef<Map<string, SenderSession>>(new Map());
  const receiverSessionsRef = useRef<Map<string, ReceiverSession>>(new Map());

  const getLocalOfflineTrackRef = useRef(getLocalOfflineTrack);
  getLocalOfflineTrackRef.current = getLocalOfflineTrack;

  const sendSignalRef = useRef(sendSignal);
  sendSignalRef.current = sendSignal;

  const joinedRef = useRef(joined);
  joinedRef.current = joined;

  const clientIdRef = useRef(clientId);
  clientIdRef.current = clientId;

  const closeSenderSession = useCallback((transferId: string) => {
    const session = senderSessionsRef.current.get(transferId);
    if (!session) return;
    session.aborted = true;
    senderSessionsRef.current.delete(transferId);
    try {
      session.dc?.close();
    } catch {
      // Ignore
    }
    try {
      session.pc.close();
    } catch {
      // Ignore
    }
  }, []);

  const closeReceiverSession = useCallback((transferId: string, result: RequestTrackP2pResult | null) => {
    const session = receiverSessionsRef.current.get(transferId);
    if (!session) return;
    session.aborted = true;
    receiverSessionsRef.current.delete(transferId);
    if (session.timeoutId !== null) {
      window.clearTimeout(session.timeoutId);
      session.timeoutId = null;
    }
    try {
      session.dc.close();
    } catch {
      // Ignore
    }
    try {
      session.pc.close();
    } catch {
      // Ignore
    }
    session.resolve(result);
  }, []);

  const clearCache = useCallback(() => {
    for (const id of Array.from(senderSessionsRef.current.keys())) {
      closeSenderSession(id);
    }
    for (const id of Array.from(receiverSessionsRef.current.keys())) {
      closeReceiverSession(id, null);
    }
    inFlightRequestsRef.current.clear();
    for (const entry of receivedCacheRef.current.values()) {
      try {
        URL.revokeObjectURL(entry.blobUrl);
      } catch {
        // Ignore
      }
    }
    receivedCacheRef.current.clear();
    setTransferStatus(null);
    setP2pError('');
  }, [closeReceiverSession, closeSenderSession]);

  useEffect(() => {
    if (!joined) {
      clearCache();
    }
  }, [joined, clearCache]);

  useEffect(() => {
    return () => {
      clearCache();
    };
  }, [clearCache]);

  const getCachedReceivedUrl = useCallback((trackId: string, hostClientId?: string): string | null => {
    if (hostClientId) {
      const exact = receivedCacheRef.current.get(`${hostClientId}:${trackId}`);
      if (exact) return exact.blobUrl;
    }
    for (const [key, value] of receivedCacheRef.current.entries()) {
      if (key.endsWith(`:${trackId}`)) {
        return value.blobUrl;
      }
    }
    return null;
  }, []);

  const evictCachedTrack = useCallback((trackId: string) => {
    for (const [key, value] of receivedCacheRef.current.entries()) {
      if (key.endsWith(`:${trackId}`)) {
        try {
          URL.revokeObjectURL(value.blobUrl);
        } catch {
          // Ignore
        }
        receivedCacheRef.current.delete(key);
      }
    }
  }, []);

  // Handle incoming WebRTC signaling (Host receiving offer/ice, Receiver receiving answer/ice/error)
  useEffect(() => {
    if (!joined) return;

    const unsubscribe = subscribeSignals((msg) => {
      const payload =
        msg.payload && typeof msg.payload === 'object'
          ? (msg.payload as Record<string, unknown>)
          : null;
      if (!payload) return;

      const transferId = typeof payload.transferId === 'string' ? payload.transferId : '';
      if (!transferId) return;

      if (msg.signalType === 'offer') {
        const trackId = typeof payload.trackId === 'string' ? payload.trackId : '';
        const sdp = payload.sdp as RTCSessionDescriptionInit | undefined;
        if (!trackId || !sdp || !sdp.type) return;

        const track = getLocalOfflineTrackRef.current(trackId);
        if (!track || track.source !== 'offline') {
          sendSignalRef.current(msg.fromClientId, 'error', {
            transferId,
            trackId,
            message: 'Thiết bị phát không còn giữ bài nhạc offline này.',
          });
          return;
        }

        if (typeof RTCPeerConnection === 'undefined') {
          sendSignalRef.current(msg.fromClientId, 'error', {
            transferId,
            trackId,
            message: 'Trình duyệt trên máy phát không hỗ trợ WebRTC P2P.',
          });
          return;
        }

        const blobPromise = getOfflineTrackBlob(track);
        const pc = new RTCPeerConnection(RTC_CONFIG);
        const session: SenderSession = {
          transferId,
          pc,
          dc: null,
          iceQueue: [],
          remoteDescSet: false,
          aborted: false,
        };
        senderSessionsRef.current.set(transferId, session);

        pc.onicecandidate = (ev) => {
          if (ev.candidate && !session.aborted) {
            sendSignalRef.current(msg.fromClientId, 'ice', {
              transferId,
              trackId,
              candidate: typeof ev.candidate.toJSON === 'function' ? ev.candidate.toJSON() : ev.candidate,
            });
          }
        };

        pc.onconnectionstatechange = () => {
          if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
            closeSenderSession(transferId);
            setTransferStatus((prev) => (prev?.trackId === trackId ? null : prev));
          }
        };

        pc.ondatachannel = (ev) => {
          const dc = ev.channel;
          session.dc = dc;
          dc.binaryType = 'arraybuffer';
          try {
            dc.bufferedAmountLowThreshold = LOW_WATER_MARK_BYTES;
          } catch {
            // Some WebViews ignore bufferedAmountLowThreshold assignment
          }

          dc.onopen = async () => {
            try {
              const blob = await blobPromise;
              if (session.aborted || dc.readyState !== 'open') return;
              if (!blob || blob.size === 0) {
                dc.send(
                  JSON.stringify({
                    kind: 'error',
                    trackId,
                    message: 'Không thể đọc dữ liệu bài hát offline trên thiết bị phát.',
                  })
                );
                window.setTimeout(() => closeSenderSession(transferId), 400);
                return;
              }

              const mimeType = normalizeAudioMimeType(blob.type, track.format, track.fileName);
              dc.send(
                JSON.stringify({
                  kind: 'meta',
                  trackId,
                  totalBytes: blob.size,
                  mimeType,
                })
              );

              let lastReportedPct = -1;
              for (let offset = 0; offset < blob.size; offset += CHUNK_SIZE_BYTES) {
                if (session.aborted || dc.readyState !== 'open') return;
                if (dc.bufferedAmount > HIGH_WATER_MARK_BYTES) {
                  await waitForBufferedAmountBelow(dc, HIGH_WATER_MARK_BYTES, session);
                }
                if (session.aborted || dc.readyState !== 'open') return;
                const end = Math.min(offset + CHUNK_SIZE_BYTES, blob.size);
                const chunkBuf = await blob.slice(offset, end).arrayBuffer();
                if (session.aborted || dc.readyState !== 'open') return;
                dc.send(chunkBuf);

                const pct = Math.min(99, Math.round((end / blob.size) * 100));
                if (pct !== lastReportedPct && (pct - lastReportedPct >= 3 || pct >= 99)) {
                  lastReportedPct = pct;
                  setTransferStatus({
                    trackId,
                    mode: 'sending',
                    progressPct: pct,
                    via: 'webrtc-p2p',
                  });
                }
              }

              if (!session.aborted && dc.readyState === 'open') {
                dc.send(JSON.stringify({ kind: 'eof', trackId }));
                await waitForBufferedAmountBelow(dc, 0, session, 12000);
              }
              setTransferStatus((prev) => (prev?.trackId === trackId ? null : prev));

              // Let receiver process EOF & close cleanly, with safe fallback cleanup
              window.setTimeout(() => closeSenderSession(transferId), 4000);
            } catch {
              setTransferStatus((prev) => (prev?.trackId === trackId ? null : prev));
              closeSenderSession(transferId);
            }
          };

          dc.onclose = () => {
            setTransferStatus((prev) => (prev?.trackId === trackId ? null : prev));
            closeSenderSession(transferId);
          };
        };

        (async () => {
          try {
            await pc.setRemoteDescription(new RTCSessionDescription(sdp));
            session.remoteDescSet = true;
            while (session.iceQueue.length > 0 && !session.aborted) {
              const cand = session.iceQueue.shift();
              if (cand) {
                await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
              }
            }
            if (session.aborted) return;
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            sendSignalRef.current(msg.fromClientId, 'answer', {
              transferId,
              trackId,
              sdp: pc.localDescription || answer,
            });
          } catch {
            closeSenderSession(transferId);
          }
        })();
        return;
      }

      if (msg.signalType === 'answer') {
        const session = receiverSessionsRef.current.get(transferId);
        const sdp = payload.sdp as RTCSessionDescriptionInit | undefined;
        if (!session || session.aborted || !sdp || !sdp.type) return;

        (async () => {
          try {
            await session.pc.setRemoteDescription(new RTCSessionDescription(sdp));
            session.remoteDescSet = true;
            while (session.iceQueue.length > 0 && !session.aborted) {
              const cand = session.iceQueue.shift();
              if (cand) {
                await session.pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
              }
            }
          } catch {
            setP2pError('Không thể thiết lập kết nối WebRTC ngang hàng trên mạng Wi-Fi.');
            setTransferStatus((prev) => (prev?.trackId === session.trackId ? null : prev));
            closeReceiverSession(transferId, null);
          }
        })();
        return;
      }

      if (msg.signalType === 'ice') {
        const candidate = payload.candidate as RTCIceCandidateInit | undefined;
        if (!candidate) return;

        const receiverSession = receiverSessionsRef.current.get(transferId);
        if (receiverSession && !receiverSession.aborted) {
          if (receiverSession.remoteDescSet) {
            void receiverSession.pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => {});
          } else {
            receiverSession.iceQueue.push(candidate);
          }
          return;
        }

        const senderSession = senderSessionsRef.current.get(transferId);
        if (senderSession && !senderSession.aborted) {
          if (senderSession.remoteDescSet) {
            void senderSession.pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => {});
          } else {
            senderSession.iceQueue.push(candidate);
          }
        }
        return;
      }

      if (msg.signalType === 'error') {
        const session = receiverSessionsRef.current.get(transferId);
        if (!session) return;
        const message =
          typeof payload.message === 'string' && payload.message
            ? payload.message
            : 'Thiết bị phát từ chối chia sẻ tệp nhạc offline.';
        setP2pError(message);
        setTransferStatus((prev) => (prev?.trackId === session.trackId ? null : prev));
        closeReceiverSession(transferId, null);
      }
    });

    return unsubscribe;
  }, [closeReceiverSession, closeSenderSession, joined, subscribeSignals]);

  const requestTrackP2p = useCallback(
    async (params: {
      hostClientId: string;
      trackId: string;
      lanStreamUrl?: string;
      format?: string;
      fileName?: string;
      skipLanHttp?: boolean;
      forceRefresh?: boolean;
    }): Promise<RequestTrackP2pResult | null> => {
      const { hostClientId, trackId, lanStreamUrl, format, fileName, skipLanHttp, forceRefresh } =
        params;
      if (!joinedRef.current || !trackId) return null;

      setP2pError('');
      const cacheKey = `${hostClientId || 'lan'}:${trackId}`;
      if (forceRefresh) {
        evictCachedTrack(trackId);
      } else {
        const existingCached = receivedCacheRef.current.get(cacheKey);
        if (existingCached) {
          return { url: existingCached.blobUrl, via: 'webrtc-p2p' };
        }
      }

      const existingPromise = inFlightRequestsRef.current.get(cacheKey);
      if (existingPromise) {
        return existingPromise;
      }

      const task = (async (): Promise<RequestTrackP2pResult | null> => {
        // Fast Path A: Direct Android APK LAN HTTP stream on same Wi-Fi (only when not skipped and not HTTPS mixed-content blocked)
        const canUseHttpLan =
          !skipLanHttp &&
          Boolean(lanStreamUrl) &&
          (isCapacitorNative() ||
            (typeof window !== 'undefined' && window.location.protocol === 'http:'));
        if (canUseHttpLan && lanStreamUrl) {
          const ok = await probeLanHttpStream(lanStreamUrl);
          if (ok && joinedRef.current) {
            return { url: lanStreamUrl, via: 'lan-http' };
          }
        }

        if (!hostClientId || hostClientId === clientIdRef.current) {
          setP2pError('Không xác định được thiết bị đang giữ tệp nhạc offline trong phòng.');
          return null;
        }

        if (typeof RTCPeerConnection === 'undefined') {
          setP2pError('Trình duyệt này không hỗ trợ WebRTC P2P để nhận nhạc cùng Wi-Fi.');
          return null;
        }

        // Universal Path B: Direct WebRTC DataChannel P2P over same Wi-Fi (zero server upload)
        const transferId = createTransferId();
        const pc = new RTCPeerConnection(RTC_CONFIG);
        const dc = pc.createDataChannel('tnhac-audio', { ordered: true });
        dc.binaryType = 'arraybuffer';

        setTransferStatus({
          trackId,
          mode: 'receiving',
          progressPct: 0,
          via: 'webrtc-p2p',
        });

        return await new Promise<RequestTrackP2pResult | null>((resolve) => {
          const chunks: BlobPart[] = [];
          let totalBytes = 0;
          let receivedBytes = 0;
          let mimeType = guessAudioMimeType(format, fileName);
          let lastPct = -1;
          let channelOpened = false;

          const timeoutId = window.setTimeout(() => {
            if (!channelOpened) {
              setP2pError(
                'Không thể kết nối trực tiếp P2P qua Wi-Fi. Hãy đảm bảo các thiết bị dùng cùng mạng Wi-Fi (không bật cách ly AP Isolation).'
              );
              setTransferStatus((prev) => (prev?.trackId === trackId ? null : prev));
              closeReceiverSession(transferId, null);
            }
          }, P2P_CONNECT_TIMEOUT_MS);

          const session: ReceiverSession = {
            transferId,
            trackId,
            hostClientId,
            pc,
            dc,
            iceQueue: [],
            remoteDescSet: false,
            aborted: false,
            timeoutId,
            resolve,
          };
          receiverSessionsRef.current.set(transferId, session);

          pc.onicecandidate = (ev) => {
            if (ev.candidate && !session.aborted) {
              sendSignalRef.current(hostClientId, 'ice', {
                transferId,
                trackId,
                candidate:
                  typeof ev.candidate.toJSON === 'function' ? ev.candidate.toJSON() : ev.candidate,
              });
            }
          };

          pc.onconnectionstatechange = () => {
            if (pc.connectionState === 'failed') {
              setP2pError(
                'Kết nối Wi-Fi ngang hàng (WebRTC) bị gián đoạn. Vui lòng thử lại hoặc kiểm tra mạng Wi-Fi.'
              );
              setTransferStatus((prev) => (prev?.trackId === trackId ? null : prev));
              closeReceiverSession(transferId, null);
            }
          };

          dc.onopen = () => {
            channelOpened = true;
            if (session.timeoutId !== null) {
              window.clearTimeout(session.timeoutId);
              session.timeoutId = null;
            }
          };

          // Strictly synchronous message handler preserves exact SCTP chunk ordering vs EOF
          dc.onmessage = (ev) => {
            if (session.aborted) return;

            if (typeof ev.data === 'string') {
              try {
                const ctrl = JSON.parse(ev.data) as {
                  kind?: string;
                  totalBytes?: number;
                  mimeType?: string;
                  message?: string;
                };
                if (ctrl.kind === 'meta') {
                  totalBytes = typeof ctrl.totalBytes === 'number' ? ctrl.totalBytes : 0;
                  mimeType = normalizeAudioMimeType(ctrl.mimeType, format, fileName);
                  setTransferStatus({
                    trackId,
                    mode: 'receiving',
                    progressPct: 0,
                    via: 'webrtc-p2p',
                  });
                } else if (ctrl.kind === 'error') {
                  setP2pError(ctrl.message || 'Không thể nhận tệp nhạc offline từ thiết bị phát.');
                  setTransferStatus((prev) => (prev?.trackId === trackId ? null : prev));
                  closeReceiverSession(transferId, null);
                } else if (ctrl.kind === 'eof') {
                  if (totalBytes > 0 && receivedBytes !== totalBytes) {
                    setP2pError('Tệp nhạc nhận qua Wi-Fi bị thiếu dữ liệu. Vui lòng thử phát lại.');
                    setTransferStatus((prev) => (prev?.trackId === trackId ? null : prev));
                    closeReceiverSession(transferId, null);
                    return;
                  }
                  const blob = new Blob(chunks, { type: mimeType });
                  if (blob.size === 0) {
                    setP2pError('Dữ liệu nhạc nhận qua Wi-Fi bị trống.');
                    setTransferStatus((prev) => (prev?.trackId === trackId ? null : prev));
                    closeReceiverSession(transferId, null);
                    return;
                  }
                  for (const [oldKey, oldVal] of receivedCacheRef.current.entries()) {
                    if (oldKey !== cacheKey) {
                      try {
                        URL.revokeObjectURL(oldVal.blobUrl);
                      } catch {
                        // Ignore
                      }
                      receivedCacheRef.current.delete(oldKey);
                    }
                  }
                  const blobUrl = URL.createObjectURL(blob);
                  receivedCacheRef.current.set(cacheKey, { blobUrl, mimeType });
                  setTransferStatus((prev) => (prev?.trackId === trackId ? null : prev));
                  closeReceiverSession(transferId, { url: blobUrl, via: 'webrtc-p2p' });
                }
              } catch {
                // Ignore malformed JSON control frame
              }
              return;
            }

            let partLen = 0;
            let partData: BlobPart | null = null;
            if (ev.data instanceof ArrayBuffer) {
              partLen = ev.data.byteLength;
              partData = ev.data;
            } else if (ev.data instanceof Blob) {
              partLen = ev.data.size;
              partData = ev.data;
            } else if (ArrayBuffer.isView(ev.data)) {
              partLen = ev.data.byteLength;
              partData = new Uint8Array(
                ev.data.buffer,
                ev.data.byteOffset,
                ev.data.byteLength
              ).slice();
            }

            if (partData && partLen > 0) {
              chunks.push(partData);
              receivedBytes += partLen;
              if (totalBytes > 0) {
                const pct = Math.min(99, Math.round((receivedBytes / totalBytes) * 100));
                if (pct !== lastPct && (pct - lastPct >= 2 || pct >= 99)) {
                  lastPct = pct;
                  setTransferStatus({
                    trackId,
                    mode: 'receiving',
                    progressPct: pct,
                    via: 'webrtc-p2p',
                  });
                }
              }
            }
          };

          dc.onerror = () => {
            setP2pError('Lỗi kênh truyền âm thanh trực tiếp qua Wi-Fi.');
            setTransferStatus((prev) => (prev?.trackId === trackId ? null : prev));
            closeReceiverSession(transferId, null);
          };

          dc.onclose = () => {
            if (!session.aborted) {
              setTransferStatus((prev) => (prev?.trackId === trackId ? null : prev));
              closeReceiverSession(transferId, null);
            }
          };

          (async () => {
            try {
              const offer = await pc.createOffer();
              await pc.setLocalDescription(offer);
              const sent = sendSignalRef.current(hostClientId, 'offer', {
                transferId,
                trackId,
                sdp: pc.localDescription || offer,
              });
              if (!sent) {
                setP2pError('Chưa kết nối tới phòng đồng bộ để gửi yêu cầu nhận nhạc Wi-Fi.');
                setTransferStatus((prev) => (prev?.trackId === trackId ? null : prev));
                closeReceiverSession(transferId, null);
              }
            } catch {
              setP2pError('Không thể khởi tạo phiên truyền nhạc P2P qua Wi-Fi.');
              setTransferStatus((prev) => (prev?.trackId === trackId ? null : prev));
              closeReceiverSession(transferId, null);
            }
          })();
        });
      })().finally(() => {
        inFlightRequestsRef.current.delete(cacheKey);
      });

      inFlightRequestsRef.current.set(cacheKey, task);
      return task;
    },
    [closeReceiverSession, evictCachedTrack]
  );

  return {
    transferStatus,
    p2pError,
    setP2pError,
    requestTrackP2p,
    getCachedReceivedUrl,
    evictCachedTrack,
    clearCache,
  };
}
