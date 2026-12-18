import type { Track } from '../types/music';
import { isCapacitorNative } from './api';
import {
  normalizeCanonicalAudioMime,
  sniffAudioMimeFromBytes,
} from './audioFallbackDecoder';
import { parseAudioTechnicalSpec } from './audioSpec';

const AUDIO_EXTS = new Set(['mp3', 'flac', 'wav', 'ogg', 'm4a', 'aac', 'webm', 'opus']);
const OFFLINE_IDB_NAME = 'tnhac_offline_cache_v1';
const OFFLINE_IDB_STORE = 'tracks';

export interface NativeCastDevice {
  id: string;
  routeId: string;
  name: string;
  description?: string;
  modelName?: string;
  ip?: string;
  isConnected?: boolean;
}

export interface NativeCastStatus {
  isConnected: boolean;
  state: 'disconnected' | 'connecting' | 'connected' | 'playing' | 'paused' | 'buffering' | 'idle' | 'unknown';
  idleReason?: 'none' | 'finished' | 'cancelled' | 'interrupted' | 'error' | 'stopped';
  deviceName?: string;
  deviceId?: string;
  ip?: string;
  volume?: number;
  muted?: boolean;
  positionSec?: number;
  durationSec?: number;
  mediaSessionId?: number;
}

export interface NativeLanSyncRoomInfo {
  roomCode: string;
  hostName: string;
  hostUrl: string;
  peerCount?: number;
  discoveredAt?: number;
}

export interface NativeLanSyncPollResult {
  roomCode: string;
  hostName?: string;
  peers: Array<{ clientId: string; name: string; role: 'host' | 'guest' }>;
  events: Array<{
    seq: number;
    type: string;
    payload: Record<string, unknown>;
  }>;
}

export interface OfflineScanProgress {
  phase: 'discovering' | 'scanning' | 'saving' | 'done';
  folderName: string;
  scanned: number;
  total: number;
  currentFileName?: string;
  addedTracks: Track[];
}

interface NativeTrackRaw {
  id: string;
  title: string;
  artist: string;
  album: string;
  folderName?: string;
  duration: number;
  format: string;
  fileName: string;
  fileSize: number;
  localObjectUrl: string;
  lanStreamUrl?: string;
  coverUrl?: string;
  lanCoverUrl?: string;
  mimeType?: string;
  sampleRate?: number;
  bitDepth?: number;
  bitrateKbps?: number;
  isLossless?: boolean;
  lyrics?: string;
}

export interface SystemVolumeInfo {
  volume: number; // 0..1
  currentStep: number;
  maxStep: number;
  minStep?: number;
  isMuted?: boolean;
  isBluetooth: boolean;
  deviceName?: string;
}

interface NativeOfflineMusicPlugin {
  addListener?: (
    eventName:
      | 'offlineScanProgress'
      | 'mediaControlAction'
      | 'systemVolumeChanged'
      | 'castStatusChanged'
      | 'castDevicesUpdated',
    cb: (data: {
      scanned?: number;
      total?: number;
      folderName?: string;
      currentFileName?: string;
      batchTracks?: NativeTrackRaw[];
      action?: string;
      seekSec?: number;
      volume?: number;
      currentStep?: number;
      maxStep?: number;
      minStep?: number;
      isMuted?: boolean;
      isBluetooth?: boolean;
      deviceName?: string;
      isConnected?: boolean;
      state?: NativeCastStatus['state'];
      idleReason?: NativeCastStatus['idleReason'];
      deviceId?: string;
      ip?: string;
      muted?: boolean;
      positionSec?: number;
      durationSec?: number;
      mediaSessionId?: number;
      devices?: NativeCastDevice[];
    }) => void
  ) => Promise<{ remove: () => Promise<void> }> | { remove: () => void };
  setBackgroundPlaybackState?(opts: {
    playing: boolean;
    keepServerAlive?: boolean;
    casting?: boolean;
    title: string;
    artist: string;
    album?: string;
    coverUrl?: string;
    durationSec?: number;
    positionSec?: number;
  }): Promise<{ ok: boolean }>;
  updateWidgetLyrics?(opts: {
    title: string;
    artist: string;
    playing: boolean;
    prev: string;
    current: string;
    next: string;
    next2?: string;
    activeStart?: number;
    activeEnd?: number;
  }): Promise<{ ok: boolean }>;
  getSystemVolume?(): Promise<SystemVolumeInfo>;
  setSystemVolume?(opts: { volume: number; showUi?: boolean }): Promise<SystemVolumeInfo>;
  consumePendingWidgetAction?(): Promise<{ action?: string; ts?: number }>;
  exitApp?(): Promise<{ ok: boolean }>;
  scanOfflineMusic(): Promise<{
    tracks: NativeTrackRaw[];
    folderName: string;
    needsPermission?: boolean;
    message?: string;
  }>;
  pickFolderAndScan(): Promise<{
    tracks: NativeTrackRaw[];
    folderName: string;
    canceled?: boolean;
  }>;
  getServerInfo?(): Promise<{
    port: number;
    lanIp: string;
    baseUrl: string;
    lanBaseUrl: string;
    deviceName?: string;
  }>;
  getDiscoveredCastDevices?(): Promise<{ devices: NativeCastDevice[] }>;
  discoverCastDevices?(opts?: { timeoutMs?: number }): Promise<{ devices: NativeCastDevice[] }>;
  castToChromecast?(opts: {
    routeId: string;
    id?: string;
    deviceId?: string;
    deviceName?: string;
    streamUrl: string;
    title: string;
    artist: string;
    album?: string;
    coverUrl?: string;
    mimeType?: string;
    startTimeSec?: number;
  }): Promise<{ ok: boolean; deviceName?: string }>;
  openCastChooserDialog?(opts: {
    streamUrl: string;
    title: string;
    artist: string;
    album?: string;
    coverUrl?: string;
    mimeType?: string;
    startTimeSec?: number;
  }): Promise<{ ok: boolean; deviceName?: string }>;
  castControl?(opts: {
    action: 'play' | 'pause' | 'resume' | 'stop' | 'seek' | 'volume' | 'mute';
    seekSec?: number;
    volume?: number;
    muted?: boolean;
  }): Promise<{ ok: boolean }>;
  disconnectCast?(): Promise<{ ok: boolean }>;
  getCastStatus?(): Promise<NativeCastStatus>;
  discoverLanSyncRooms?(opts?: { timeoutMs?: number }): Promise<{
    rooms: NativeLanSyncRoomInfo[];
    serverUrls?: string[];
  }>;
  startLanSyncRoom?(opts: {
    roomCode: string;
    hostName: string;
    clientId: string;
  }): Promise<{
    ok: boolean;
    roomCode: string;
    hostUrl: string;
    lanIp: string;
    port: number;
  }>;
  stopLanSyncRoom?(): Promise<{ ok: boolean }>;
  readLrcFile?(opts: {
    fileName?: string;
    title?: string;
    artist?: string;
  }): Promise<{ found: boolean; content?: string }>;
  saveLrcFile?(opts: {
    fileName?: string;
    title?: string;
    artist?: string;
    content: string;
  }): Promise<{ ok: boolean; fileName?: string; path?: string }>;
  deleteLrcFile?(opts: {
    fileName?: string;
    title?: string;
    artist?: string;
  }): Promise<{ ok: boolean; deleted?: boolean }>;
  vibratePattern?(opts: {
    pattern: number[];
    amplitude?: number;
  }): Promise<{ ok: boolean }>;
  openExternalUrl?(opts: {
    url: string;
  }): Promise<{ ok: boolean; url?: string }>;
}

interface PersistedOfflineRecord {
  track: Track;
  audioBlob?: Blob;
  coverBlob?: Blob;
}

function getNativeOfflinePlugin(): NativeOfflineMusicPlugin | null {
  if (typeof window === 'undefined') return null;
  const cap = (window as unknown as {
    Capacitor?: {
      Plugins?: { OfflineMusic?: NativeOfflineMusicPlugin };
    };
  }).Capacitor;
  return cap?.Plugins?.OfflineMusic || null;
}

export function hasNativeOfflineScanner(): boolean {
  return isCapacitorNative() && Boolean(getNativeOfflinePlugin());
}

export function isAudioFile(fileName: string): boolean {
  const ext = fileName.split('.').pop()?.toLowerCase() || '';
  return AUDIO_EXTS.has(ext);
}

const MIME_BY_EXT: Record<string, string> = {
  mp3: 'audio/mpeg',
  flac: 'audio/flac',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  opus: 'audio/opus',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  webm: 'audio/webm',
  alac: 'audio/mp4',
  aiff: 'audio/aiff',
};

export function inferAudioMime(fileName?: string, format?: string): string {
  const ext = (fileName?.split('.').pop() || format || '').toLowerCase().trim();
  return MIME_BY_EXT[ext] || 'audio/mpeg';
}

export async function ensurePlayableAudioBlob(
  blob: Blob,
  track: Pick<Track, 'fileName' | 'title' | 'format'>
): Promise<Blob | null> {
  if (!blob || blob.size <= 0) return null;
  let sniffedMime: string | null = null;
  try {
    const probeLen = Math.min(4096, blob.size);
    const headerBuf = await blob.slice(0, probeLen).arrayBuffer();
    if (headerBuf.byteLength === 0) return null;
    const bytes = new Uint8Array(headerBuf);
    const head = String.fromCharCode(...bytes.slice(0, Math.min(16, bytes.length)))
      .trimStart()
      .toLowerCase();
    if (head.startsWith('<!doctype') || head.startsWith('<html') || head.startsWith('{"error"')) {
      return null;
    }
    sniffedMime = sniffAudioMimeFromBytes(bytes);
  } catch {
    // Unreadable File/Blob reference (e.g. after app update or revoked permission)
    return null;
  }

  const rawType = (blob.type || '').split(';')[0].trim().toLowerCase();
  const extMime = normalizeCanonicalAudioMime('', track.fileName || track.title, track.format);
  const targetMime =
    sniffedMime ||
    normalizeCanonicalAudioMime(rawType, track.fileName || track.title, track.format) ||
    extMime;

  if (rawType === targetMime) {
    return blob;
  }
  return blob.slice(0, blob.size, targetMime);
}

/**
 * Repairs common Vietnamese mojibake (UTF-8 misread as Latin-1, or Windows-1258/1252 issues).
 */
export function fixMojibakeText(input?: string): string {
  if (!input) return '';
  let text = input.replace(/\0+/g, '').trim();
  if (!text) return '';

  // Check if string contains telltale UTF-8-as-Latin1 byte clusters (e.g. Ã´, Ã , áº¡, Ä©)
  if (/[\u00C2\u00C3\u00C4\u00C5\u00E1\u00E2]/.test(text)) {
    try {
      const bytes = new Uint8Array(text.length);
      let isByteString = true;
      for (let i = 0; i < text.length; i += 1) {
        const code = text.charCodeAt(i);
        if (code > 0xff) {
          isByteString = false;
          break;
        }
        bytes[i] = code;
      }
      if (isByteString) {
        const decoded = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
        if (decoded && !decoded.includes('\uFFFD')) {
          text = decoded.trim();
        }
      }
    } catch {
      // ignore invalid UTF-8
    }
  }
  return text;
}

function decodeId3Bytes(encoding: number, raw: Uint8Array): string {
  if (raw.length === 0) return '';
  try {
    if (encoding === 0) {
      // Many Vietnamese MP3 files store UTF-8 bytes in encoding=0 (ISO-8859-1) frames!
      try {
        const utf8Attempt = new TextDecoder('utf-8', { fatal: true }).decode(raw);
        if (utf8Attempt) return utf8Attempt.replace(/\0+$/g, '').trim();
      } catch {
        // Fallback to Windows-1258 -> Windows-1252 -> latin1
      }
      try {
        const win1258 = new TextDecoder('windows-1258').decode(raw);
        if (win1258 && !win1258.includes('\uFFFD')) {
          return win1258.replace(/\0+$/g, '').trim();
        }
      } catch {
        // Not all browsers support windows-1258 label
      }
      return fixMojibakeText(new TextDecoder('windows-1252').decode(raw));
    }
    if (encoding === 1) {
      if (raw.length >= 2 && raw[0] === 0xfe && raw[1] === 0xff) {
        return new TextDecoder('utf-16be').decode(raw.subarray(2)).replace(/\0+$/g, '').trim();
      }
      if (raw.length >= 2 && raw[0] === 0xff && raw[1] === 0xfe) {
        return new TextDecoder('utf-16le').decode(raw.subarray(2)).replace(/\0+$/g, '').trim();
      }
      return new TextDecoder('utf-16le').decode(raw).replace(/\0+$/g, '').trim();
    }
    if (encoding === 2) {
      return new TextDecoder('utf-16be').decode(raw).replace(/\0+$/g, '').trim();
    }
    return fixMojibakeText(new TextDecoder('utf-8').decode(raw));
  } catch {
    return '';
  }
}

function parseNameAndArtist(fileName: string): { title: string; artist: string } {
  const base = fixMojibakeText(fileName.replace(/\.[^.]+$/, ''));
  const parts = base.split(' - ');
  if (parts.length >= 2) {
    return {
      artist: parts[0].trim() || 'Nghệ sĩ chưa xác định',
      title: parts.slice(1).join(' - ').trim() || base,
    };
  }
  return {
    title: base.trim() || 'Bản nhạc Offline',
    artist: 'Nghệ sĩ chưa xác định',
  };
}

function detectImageBlobFromBytes(bytes: Uint8Array): Blob | null {
  if (bytes.length < 12) return null;
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return new Blob([bytes.slice()], { type: 'image/jpeg' });
  }
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return new Blob([bytes.slice()], { type: 'image/png' });
  }
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return new Blob([bytes.slice()], { type: 'image/webp' });
  }
  return null;
}

interface BrowserAudioMetadata {
  title?: string;
  artist?: string;
  album?: string;
  lyrics?: string;
  coverBlob?: Blob;
  coverUrl?: string;
  sampleRate?: number;
  bitDepth?: number;
  bitrateKbps?: number;
  isLossless?: boolean;
  specDurationSec?: number;
}

function detectImageBlobWithOffset(bytes: Uint8Array): Blob | null {
  const direct = detectImageBlobFromBytes(bytes);
  if (direct) return direct;
  const maxProbe = Math.min(bytes.length, 64);
  for (let i = 1; i + 12 < maxProbe; i += 1) {
    const found = detectImageBlobFromBytes(bytes.subarray(i));
    if (found) return found;
  }
  return null;
}

async function compressCoverBlobIfNeeded(blob: Blob): Promise<Blob> {
  if (blob.size <= 12 * 1024 || typeof document === 'undefined') {
    return blob;
  }
  const objUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('cover decode failed'));
      el.src = objUrl;
    });
    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    if (!w || !h) return blob;
    const maxDim = 320;
    const ratio = Math.min(1, maxDim / Math.max(w, h));
    const targetW = Math.max(1, Math.round(w * ratio));
    const targetH = Math.max(1, Math.round(h * ratio));
    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return blob;
    ctx.drawImage(img, 0, 0, targetW, targetH);
    const outBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.76)
    );
    canvas.width = 0;
    canvas.height = 0;
    if (outBlob && outBlob.size > 0 && outBlob.size < blob.size) {
      return outBlob;
    }
    return blob;
  } catch {
    return blob;
  } finally {
    URL.revokeObjectURL(objUrl);
  }
}

function readUint32BE(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] << 24) |
      (bytes[offset + 1] << 16) |
      (bytes[offset + 2] << 8) |
      bytes[offset + 3]) >>>
    0
  );
}

function readUint32LE(bytes: Uint8Array, offset: number): number {
  return (
    (bytes[offset] |
      (bytes[offset + 1] << 8) |
      (bytes[offset + 2] << 16) |
      (bytes[offset + 3] << 24)) >>>
    0
  );
}

function findAsciiSequence(bytes: Uint8Array, ascii: string, start = 0): number {
  const codes = Array.from(ascii).map((ch) => ch.charCodeAt(0));
  outer: for (let i = Math.max(0, start); i <= bytes.length - codes.length; i += 1) {
    for (let j = 0; j < codes.length; j += 1) {
      if (bytes[i + j] !== codes[j]) continue outer;
    }
    return i;
  }
  return -1;
}

function parseBrowserFlacMeta(bytes: Uint8Array, meta: BrowserAudioMetadata): void {
  if (
    bytes.length < 8 ||
    bytes[0] !== 0x66 ||
    bytes[1] !== 0x4c ||
    bytes[2] !== 0x61 ||
    bytes[3] !== 0x43
  ) {
    return;
  }

  let offset = 4;
  while (offset + 4 <= bytes.length) {
    const header = bytes[offset];
    const isLast = (header & 0x80) !== 0;
    const blockType = header & 0x7f;
    const blockSize =
      (bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3];
    const blockStart = offset + 4;
    const blockEnd = Math.min(bytes.length, blockStart + blockSize);
    const block = bytes.subarray(blockStart, blockEnd);

    if (blockType === 4 && block.length >= 8) {
      try {
        let p = 0;
        const vendorLen = readUint32LE(block, p);
        p += 4 + vendorLen;
        if (p + 4 <= block.length) {
          const count = readUint32LE(block, p);
          p += 4;
          for (let i = 0; i < count && p + 4 <= block.length; i += 1) {
            const len = readUint32LE(block, p);
            p += 4;
            if (p + len > block.length) break;
            const entry = new TextDecoder('utf-8').decode(block.subarray(p, p + len));
            p += len;
            const eq = entry.indexOf('=');
            if (eq > 0) {
              const key = entry.slice(0, eq).toUpperCase();
              const val = fixMojibakeText(entry.slice(eq + 1));
              if (key === 'TITLE' && val) meta.title = val;
              else if (key === 'ARTIST' && val) meta.artist = val;
              else if (key === 'ALBUM' && val) meta.album = val;
              else if (key === 'LYRICS' && val) meta.lyrics = val;
            }
          }
        }
      } catch {
        // Ignore malformed vorbis block
      }
    } else if (blockType === 6 && block.length > 32 && !meta.coverBlob) {
      try {
        let p = 4; // skip picture type
        if (p + 4 <= block.length) {
          const mimeLen = readUint32BE(block, p);
          p += 4 + mimeLen;
          if (p + 4 <= block.length) {
            const descLen = readUint32BE(block, p);
            p += 4 + descLen + 16; // skip width, height, depth, colors
            if (p + 4 <= block.length) {
              const dataLen = readUint32BE(block, p);
              p += 4;
              const imgSlice = block.subarray(p, Math.min(block.length, p + dataLen));
              const imgBlob = detectImageBlobWithOffset(imgSlice);
              if (imgBlob) {
                meta.coverBlob = imgBlob;
                meta.coverUrl = URL.createObjectURL(imgBlob);
              }
            }
          }
        }
      } catch {
        // Ignore malformed FLAC picture block
      }
    }

    offset = blockStart + blockSize;
    if (isLast) break;
  }
}

function parseBrowserMp4Covr(bytes: Uint8Array, meta: BrowserAudioMetadata): void {
  if (meta.coverBlob) return;
  let searchFrom = 0;
  while (searchFrom < bytes.length) {
    const covrIdx = findAsciiSequence(bytes, 'covr', searchFrom);
    if (covrIdx < 4 || covrIdx + 24 >= bytes.length) break;
    const covrSize = readUint32BE(bytes, covrIdx - 4);
    const covrEnd =
      covrSize >= 16 && covrIdx - 4 + covrSize <= bytes.length
        ? covrIdx - 4 + covrSize
        : bytes.length;
    const dataIdx = findAsciiSequence(bytes, 'data', covrIdx);
    if (dataIdx >= 4 && dataIdx < covrEnd && dataIdx + 12 < covrEnd) {
      const dataSize = readUint32BE(bytes, dataIdx - 4);
      const imgStart = dataIdx + 12;
      const imgEnd = Math.min(covrEnd, dataIdx - 4 + dataSize);
      const imgBlob = detectImageBlobWithOffset(bytes.subarray(imgStart, imgEnd));
      if (imgBlob) {
        meta.coverBlob = imgBlob;
        meta.coverUrl = URL.createObjectURL(imgBlob);
        return;
      }
    }
    searchFrom = covrIdx + 4;
  }
}

async function extractBrowserMetadata(file: File): Promise<BrowserAudioMetadata> {
  const meta: BrowserAudioMetadata = {};
  try {
    const initialSliceSize = Math.min(file.size, 524288);
    let buf = await file.slice(0, initialSliceSize).arrayBuffer();
    let bytes = new Uint8Array(buf);
    if (bytes.length < 10) return meta;

    const spec = parseAudioTechnicalSpec(bytes, file.name, file.size);
    meta.sampleRate = spec.sampleRate;
    meta.bitDepth = spec.bitDepth;
    meta.bitrateKbps = spec.bitrateKbps;
    meta.isLossless = spec.isLossless;
    meta.specDurationSec = spec.durationSec;

    const ext = file.name.split('.').pop()?.toLowerCase() || '';

    // Expand read buffer up to 3 MB when ID3v2 or FLAC metadata blocks exceed 512 KB
    if (bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) {
      const tagSize =
        ((bytes[6] & 0x7f) << 21) |
        ((bytes[7] & 0x7f) << 14) |
        ((bytes[8] & 0x7f) << 7) |
        (bytes[9] & 0x7f);
      if (10 + tagSize > initialSliceSize && file.size > initialSliceSize) {
        const expandedSize = Math.min(file.size, 3 * 1024 * 1024, 10 + tagSize);
        buf = await file.slice(0, expandedSize).arrayBuffer();
        bytes = new Uint8Array(buf);
      }
    } else if (
      (ext === 'flac' ||
        (bytes[0] === 0x66 && bytes[1] === 0x4c && bytes[2] === 0x61 && bytes[3] === 0x43)) &&
      file.size > initialSliceSize
    ) {
      // Probe if FLAC metadata blocks span past 512 KB
      let probeOffset = 4;
      let needsExpand = false;
      while (probeOffset + 4 <= bytes.length) {
        const isLast = (bytes[probeOffset] & 0x80) !== 0;
        const blockSize =
          (bytes[probeOffset + 1] << 16) |
          (bytes[probeOffset + 2] << 8) |
          bytes[probeOffset + 3];
        const nextOffset = probeOffset + 4 + blockSize;
        if (nextOffset > bytes.length) {
          needsExpand = true;
          break;
        }
        probeOffset = nextOffset;
        if (isLast) break;
      }
      if (needsExpand) {
        const expandedSize = Math.min(file.size, 3 * 1024 * 1024);
        buf = await file.slice(0, expandedSize).arrayBuffer();
        bytes = new Uint8Array(buf);
      }
    }

    // FLAC metadata & embedded picture
    if (
      ext === 'flac' ||
      (bytes[0] === 0x66 && bytes[1] === 0x4c && bytes[2] === 0x61 && bytes[3] === 0x43)
    ) {
      parseBrowserFlacMeta(bytes, meta);
    }

    // M4A/MP4/ALAC technical spec + embedded covr
    if (ext === 'm4a' || ext === 'mp4' || ext === 'alac' || ext === 'aac') {
      parseBrowserMp4Covr(bytes, meta);
      if ((!meta.sampleRate || !meta.coverBlob) && file.size > bytes.length) {
        const tailStart = Math.max(0, file.size - 1048576);
        const tailBuf = await file.slice(tailStart, file.size).arrayBuffer();
        const tailBytes = new Uint8Array(tailBuf);
        if (!meta.sampleRate) {
          const tailSpec = parseAudioTechnicalSpec(tailBytes, file.name, file.size);
          if (tailSpec.sampleRate) meta.sampleRate = tailSpec.sampleRate;
          if (tailSpec.bitDepth) meta.bitDepth = tailSpec.bitDepth;
          if (tailSpec.isLossless !== undefined) meta.isLossless = tailSpec.isLossless;
        }
        if (!meta.coverBlob) {
          parseBrowserMp4Covr(tailBytes, meta);
        }
      }
    }

    // ID3v2 header (at byte 0 or embedded inside WAV/AIFF chunk)
    const id3Offset =
      bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33
        ? 0
        : findAsciiSequence(bytes, 'ID3', 0);

    if (id3Offset >= 0 && id3Offset + 10 <= bytes.length) {
      const id3Bytes = id3Offset === 0 ? bytes : bytes.subarray(id3Offset);
      const version = id3Bytes[3];
      const tagSize =
        ((id3Bytes[6] & 0x7f) << 21) |
        ((id3Bytes[7] & 0x7f) << 14) |
        ((id3Bytes[8] & 0x7f) << 7) |
        (id3Bytes[9] & 0x7f);
      let offset = 10;
      const end = Math.min(id3Bytes.length, 10 + tagSize);

      while (offset + 10 <= end) {
        if (version === 2) {
          if (offset + 6 > end) break;
          const id3 = String.fromCharCode(
            id3Bytes[offset],
            id3Bytes[offset + 1],
            id3Bytes[offset + 2]
          );
          if (!/^[A-Z0-9]{3}$/.test(id3)) break;
          const size =
            (id3Bytes[offset + 3] << 16) |
            (id3Bytes[offset + 4] << 8) |
            id3Bytes[offset + 5];
          if (size <= 0) break;
          const payload = id3Bytes.subarray(offset + 6, Math.min(end, offset + 6 + size));
          if (id3 === 'TT2' && payload.length > 1) {
            meta.title = decodeId3Bytes(payload[0], payload.subarray(1));
          } else if (id3 === 'TP1' && payload.length > 1) {
            meta.artist = decodeId3Bytes(payload[0], payload.subarray(1));
          } else if (id3 === 'TAL' && payload.length > 1) {
            meta.album = decodeId3Bytes(payload[0], payload.subarray(1));
          } else if (id3 === 'PIC' && payload.length > 6 && !meta.coverBlob) {
            const encoding = payload[0];
            let p = 5;
            if (encoding === 1 || encoding === 2) {
              while (p + 1 < payload.length) {
                if (payload[p] === 0 && payload[p + 1] === 0) {
                  p += 2;
                  break;
                }
                p += 2;
              }
            } else {
              const descEnd = payload.indexOf(0, p);
              p = descEnd >= 0 ? descEnd + 1 : p;
            }
            const imgBlob = detectImageBlobWithOffset(payload.subarray(p));
            if (imgBlob) {
              meta.coverBlob = imgBlob;
              meta.coverUrl = URL.createObjectURL(imgBlob);
            }
          }
          offset += 6 + size;
          continue;
        }

        const id = String.fromCharCode(
          id3Bytes[offset],
          id3Bytes[offset + 1],
          id3Bytes[offset + 2],
          id3Bytes[offset + 3]
        );
        if (!/^[A-Z0-9]{4}$/.test(id)) break;
        const size =
          version === 4
            ? ((id3Bytes[offset + 4] & 0x7f) << 21) |
              ((id3Bytes[offset + 5] & 0x7f) << 14) |
              ((id3Bytes[offset + 6] & 0x7f) << 7) |
              (id3Bytes[offset + 7] & 0x7f)
            : readUint32BE(id3Bytes, offset + 4);
        if (size <= 0) break;
        const payloadStart = offset + 10;
        const payloadEnd = Math.min(end, payloadStart + size);
        const payload = id3Bytes.subarray(payloadStart, payloadEnd);

        if (id === 'TIT2' && payload.length > 1) {
          meta.title = decodeId3Bytes(payload[0], payload.subarray(1));
        } else if (id === 'TPE1' && payload.length > 1) {
          meta.artist = decodeId3Bytes(payload[0], payload.subarray(1));
        } else if (id === 'TALB' && payload.length > 1) {
          meta.album = decodeId3Bytes(payload[0], payload.subarray(1));
        } else if (id === 'USLT' && payload.length > 5 && !meta.lyrics) {
          const encoding = payload[0];
          let p = 4;
          if (encoding === 1 || encoding === 2) {
            while (p + 1 < payload.length) {
              if (payload[p] === 0 && payload[p + 1] === 0) {
                p += 2;
                break;
              }
              p += 2;
            }
          } else {
            const descEnd = payload.indexOf(0, p);
            p = descEnd >= 0 ? descEnd + 1 : p;
          }
          meta.lyrics = decodeId3Bytes(encoding, payload.subarray(p));
        } else if (id === 'APIC' && payload.length > 6 && !meta.coverBlob) {
          const encoding = payload[0];
          const mimeEnd = payload.indexOf(0, 1);
          if (mimeEnd > 0) {
            let p = mimeEnd + 2;
            if (encoding === 1 || encoding === 2) {
              while (p + 1 < payload.length) {
                if (payload[p] === 0 && payload[p + 1] === 0) {
                  p += 2;
                  break;
                }
                p += 2;
              }
            } else {
              const descEnd = payload.indexOf(0, p);
              p = descEnd >= 0 ? descEnd + 1 : p;
            }
            const imgBlob = detectImageBlobWithOffset(payload.subarray(p));
            if (imgBlob) {
              meta.coverBlob = imgBlob;
              meta.coverUrl = URL.createObjectURL(imgBlob);
            }
          }
        }
        offset = payloadStart + size;
      }
    }
    if (meta.coverBlob) {
      const compressedCover = await compressCoverBlobIfNeeded(meta.coverBlob);
      if (compressedCover !== meta.coverBlob) {
        if (meta.coverUrl?.startsWith('blob:')) {
          URL.revokeObjectURL(meta.coverUrl);
        }
        meta.coverBlob = compressedCover;
        meta.coverUrl = URL.createObjectURL(compressedCover);
      }
    }
  } catch {
    return meta;
  }
  return meta;
}

function probeAudioDuration(objectUrl: string): Promise<number> {
  return new Promise((resolve) => {
    const audio = document.createElement('audio');
    let settled = false;
    const finish = (val: number) => {
      if (settled) return;
      settled = true;
      audio.src = '';
      resolve(val);
    };
    const timer = window.setTimeout(() => finish(0), 1500);
    audio.preload = 'metadata';
    audio.onloadedmetadata = () => {
      window.clearTimeout(timer);
      finish(Number.isFinite(audio.duration) ? audio.duration : 0);
    };
    audio.onerror = () => {
      window.clearTimeout(timer);
      finish(0);
    };
    audio.src = objectUrl;
  });
}

// ---------------- IndexedDB Offline Persistence ----------------

function openOfflineDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(OFFLINE_IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(OFFLINE_IDB_STORE)) {
        db.createObjectStore(OFFLINE_IDB_STORE, { keyPath: 'track.id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB'));
  });
}

function buildCleanIdbRecord(item: {
  track: Track;
  audioBlob?: Blob;
  coverBlob?: Blob;
}): PersistedOfflineRecord {
  const cleanTrack: Track = {
    ...item.track,
    localObjectUrl: item.track.localObjectUrl?.startsWith('blob:') ? undefined : item.track.localObjectUrl,
    fallbackObjectUrl: undefined,
    coverUrl: item.track.coverUrl?.startsWith('blob:') ? undefined : item.track.coverUrl,
  };
  return {
    track: cleanTrack,
    audioBlob: item.audioBlob,
    coverBlob: item.coverBlob,
  };
}

export async function saveOfflineTracksToIdb(
  entries: Array<{ track: Track; audioBlob?: Blob; coverBlob?: Blob }>
): Promise<void> {
  if (entries.length === 0) return;
  let db: IDBDatabase | null = null;
  try {
    db = await openOfflineDb();
    const tx = db.transaction(OFFLINE_IDB_STORE, 'readwrite');
    const store = tx.objectStore(OFFLINE_IDB_STORE);
    for (const item of entries) {
      store.put(buildCleanIdbRecord(item));
    }
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('IDB transaction aborted'));
    });
    return;
  } catch {
    // Batch failed (e.g., quota or single large file); fall back to per-item puts so tracks aren't lost
    if (db) {
      for (const item of entries) {
        try {
          const singleTx = db.transaction(OFFLINE_IDB_STORE, 'readwrite');
          singleTx.objectStore(OFFLINE_IDB_STORE).put(buildCleanIdbRecord(item));
          await new Promise<void>((resolve, reject) => {
            singleTx.oncomplete = () => resolve();
            singleTx.onerror = () => reject(singleTx.error);
            singleTx.onabort = () => reject(singleTx.error);
          });
        } catch {
          // If storing full audioBlob exceeds quota, persist metadata + cover so the track remains indexed
          if (item.audioBlob) {
            try {
              const metaTx = db.transaction(OFFLINE_IDB_STORE, 'readwrite');
              metaTx
                .objectStore(OFFLINE_IDB_STORE)
                .put(buildCleanIdbRecord({ track: item.track, coverBlob: item.coverBlob }));
              await new Promise<void>((resolve) => {
                metaTx.oncomplete = () => resolve();
                metaTx.onerror = () => resolve();
                metaTx.onabort = () => resolve();
              });
            } catch {
              // Ignore
            }
          }
        }
      }
    }
  } finally {
    try {
      db?.close();
    } catch {
      // Ignore
    }
  }
}

export async function loadOfflineTracksFromIdb(): Promise<Track[]> {
  try {
    const db = await openOfflineDb();
    const tx = db.transaction(OFFLINE_IDB_STORE, 'readonly');
    const store = tx.objectStore(OFFLINE_IDB_STORE);
    const records = await new Promise<PersistedOfflineRecord[]>((resolve, reject) => {
      const req = store.getAll();
      req.onsuccess = () =>
        resolve(Array.isArray(req.result) ? (req.result as PersistedOfflineRecord[]) : []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    const tracks: Track[] = [];
    for (const rec of records) {
      if (rec?.track) {
        const track = { ...rec.track };
        if (rec.coverBlob && !track.coverUrl) {
          track.coverUrl = URL.createObjectURL(rec.coverBlob);
        }
        tracks.push(track);
      }
    }
    return tracks;
  } catch {
    return [];
  }
}

export async function clearOfflineIdb(): Promise<void> {
  try {
    const db = await openOfflineDb();
    const tx = db.transaction(OFFLINE_IDB_STORE, 'readwrite');
    tx.objectStore(OFFLINE_IDB_STORE).clear();
    await new Promise<void>((resolve) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
    db.close();
  } catch {
    // Ignore IDB errors
  }
}

export async function updateOfflineTrackLyricsInIdb(
  trackId: string,
  lyrics: string
): Promise<void> {
  if (!trackId) return;
  try {
    const db = await openOfflineDb();
    const tx = db.transaction(OFFLINE_IDB_STORE, 'readwrite');
    const store = tx.objectStore(OFFLINE_IDB_STORE);
    const existing = await new Promise<PersistedOfflineRecord | undefined>((resolve) => {
      const req = store.get(trackId);
      req.onsuccess = () => resolve(req.result as PersistedOfflineRecord | undefined);
      req.onerror = () => resolve(undefined);
    });
    if (existing) {
      store.put({
        ...existing,
        track: {
          ...existing.track,
          lyrics: lyrics.trim() ? lyrics : undefined,
          updatedAt: new Date().toISOString(),
        },
      });
    }
    await new Promise<void>((resolve) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
    db.close();
  } catch {
    // Ignore IDB errors
  }
}

export async function updateOfflineTrackMetadataInIdb(
  trackId: string,
  patch: {
    title?: string;
    artist?: string;
    album?: string;
    coverBlob?: Blob | null;
    coverUrl?: string | null;
  }
): Promise<void> {
  if (!trackId) return;
  try {
    const db = await openOfflineDb();
    const tx = db.transaction(OFFLINE_IDB_STORE, 'readwrite');
    const store = tx.objectStore(OFFLINE_IDB_STORE);
    const existing = await new Promise<PersistedOfflineRecord | undefined>((resolve) => {
      const req = store.get(trackId);
      req.onsuccess = () => resolve(req.result as PersistedOfflineRecord | undefined);
      req.onerror = () => resolve(undefined);
    });
    if (existing) {
      let nextCoverBlob = existing.coverBlob;
      let nextCoverUrl = existing.track.coverUrl;

      if (patch.coverBlob !== undefined) {
        nextCoverBlob = patch.coverBlob || undefined;
        nextCoverUrl = undefined;
      } else if (patch.coverUrl !== undefined) {
        nextCoverBlob = undefined;
        nextCoverUrl = patch.coverUrl && !patch.coverUrl.startsWith('blob:')
          ? patch.coverUrl
          : undefined;
      }

      store.put({
        ...existing,
        coverBlob: nextCoverBlob,
        track: {
          ...existing.track,
          title: patch.title !== undefined ? patch.title : existing.track.title,
          artist: patch.artist !== undefined ? patch.artist : existing.track.artist,
          album: patch.album !== undefined ? patch.album : existing.track.album,
          coverUrl: nextCoverUrl,
          updatedAt: new Date().toISOString(),
        },
      });
    }
    await new Promise<void>((resolve) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
    db.close();
  } catch {
    // Ignore IDB errors
  }
}

export async function getOfflineTrackBlob(track: Track): Promise<Blob | null> {
  try {
    const db = await openOfflineDb();
    const tx = db.transaction(OFFLINE_IDB_STORE, 'readonly');
    const rec = await new Promise<PersistedOfflineRecord | undefined>((resolve) => {
      const req = tx.objectStore(OFFLINE_IDB_STORE).get(track.id);
      req.onsuccess = () => resolve(req.result as PersistedOfflineRecord | undefined);
      req.onerror = () => resolve(undefined);
    });
    db.close();
    if (rec?.audioBlob) {
      const verified = await ensurePlayableAudioBlob(rec.audioBlob, track);
      if (verified) return verified;
    }
  } catch {
    // Ignore IDB lookup failure
  }

  const candidateUrls = [
    track.localObjectUrl,
    track.fallbackObjectUrl,
    track.lanStreamUrl,
  ].filter((u): u is string => Boolean(u && u.trim()));

  for (const candidateUrl of candidateUrls) {
    try {
      const res = await fetch(candidateUrl);
      if (!res.ok) continue;
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (
        contentType.includes('text/html') ||
        contentType.includes('application/json') ||
        contentType.includes('text/plain')
      ) {
        continue;
      }
      const fetched = await res.blob();
      const verified = await ensurePlayableAudioBlob(fetched, track);
      if (verified) return verified;
    } catch {
      // Try next candidate
    }
  }
  return null;
}

export async function filesToOfflineTracks(
  files: File[],
  folderLabel = 'Thư mục trên máy',
  onProgress?: (progress: OfflineScanProgress) => void,
  folderByFile?: WeakMap<File, string>
): Promise<Track[]> {
  const audioFiles = files.filter((f) => isAudioFile(f.name));
  const total = audioFiles.length;
  if (total === 0) {
    onProgress?.({
      phase: 'done',
      folderName: folderLabel,
      scanned: 0,
      total: 0,
      addedTracks: [],
    });
    return [];
  }

  const tracks: Track[] = [];
  let persistBuffer: Array<{ track: Track; audioBlob: Blob; coverBlob?: Blob }> = [];
  let pendingBatch: Track[] = [];
  let scanned = 0;
  let cursor = 0;
  let lastEmitAt = 0;
  let persistChain: Promise<void> = Promise.resolve();
  const shouldProbeHtmlDuration = total <= 60;
  const CONCURRENCY = Math.min(2, Math.max(1, total));
  const IDB_CHUNK = 6;

  const enqueuePersistChunk = (force = false) => {
    if (!force && persistBuffer.length < IDB_CHUNK) return;
    if (persistBuffer.length === 0) return;
    const chunk = persistBuffer;
    persistBuffer = [];
    persistChain = persistChain.then(() => saveOfflineTracksToIdb(chunk));
  };

  const flushBatch = async (currentFileName?: string, force = false) => {
    const now = Date.now();
    if (!force && pendingBatch.length < 12 && now - lastEmitAt < 120) return;
    if (pendingBatch.length === 0 && !force) return;
    const batch = pendingBatch;
    pendingBatch = [];
    lastEmitAt = now;
    onProgress?.({
      phase: 'scanning',
      folderName: folderLabel,
      scanned,
      total,
      currentFileName,
      addedTracks: batch,
    });
    // Yield frame so React renders live progress & incoming list rows smoothly
    await new Promise<void>((r) => setTimeout(r, 0));
  };

  const processOneFile = async (file: File) => {
    const parsed = parseNameAndArtist(file.name);
    const ext = (file.name.split('.').pop() || 'AUDIO').toUpperCase().slice(0, 6);
    const normalizedBlob =
      (await ensurePlayableAudioBlob(file, {
        fileName: file.name,
        title: parsed.title,
        format: ext,
      })) || file;
    const objectUrl = URL.createObjectURL(normalizedBlob);

    const meta = await extractBrowserMetadata(file);
    let duration = meta.specDurationSec || 0;
    if (duration <= 0 && shouldProbeHtmlDuration) {
      duration = await probeAudioDuration(objectUrl);
    }

    const title = fixMojibakeText(meta.title) || parsed.title;
    const artist = fixMojibakeText(meta.artist) || parsed.artist;
    const relPath = (file as File & { webkitRelativePath?: string }).webkitRelativePath || '';
    const relParts = relPath.split('/').filter(Boolean);
    const relParentFolder = relParts.length >= 2 ? relParts[relParts.length - 2] : '';
    const scannedFolderName =
      fixMojibakeText(folderByFile?.get(file)) ||
      fixMojibakeText(relParentFolder) ||
      fixMojibakeText(folderLabel) ||
      'Thư mục trên máy';
    const album = fixMojibakeText(meta.album) || scannedFolderName;

    let bitrateKbps = meta.bitrateKbps;
    if (!bitrateKbps && duration > 0 && file.size > 0) {
      bitrateKbps = Math.round((file.size * 8) / (duration * 1000));
    } else if (!bitrateKbps && /320/.test(file.name)) {
      bitrateKbps = 320;
    }

    const nowIso = new Date().toISOString();
    const track: Track = {
      id: `offline-${crypto.randomUUID().slice(0, 8)}`,
      title,
      artist,
      album,
      folderName: scannedFolderName,
      duration,
      format: ext,
      fileName: fixMojibakeText(file.name) || file.name,
      fileSize: file.size,
      source: 'offline',
      localObjectUrl: objectUrl,
      bitrateKbps,
      sampleRate: meta.sampleRate,
      bitDepth: meta.bitDepth,
      isLossless: meta.isLossless,
      coverUrl: meta.coverUrl,
      lyrics: meta.lyrics,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    tracks.push(track);
    pendingBatch.push(track);
    persistBuffer.push({
      track,
      audioBlob: normalizedBlob,
      coverBlob: meta.coverBlob,
    });
    enqueuePersistChunk(false);
    scanned += 1;
    await flushBatch(file.name, false);
  };

  const worker = async () => {
    while (cursor < total) {
      const idx = cursor;
      cursor += 1;
      await processOneFile(audioFiles[idx]);
    }
  };

  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));
  await flushBatch(undefined, true);

  onProgress?.({
    phase: 'saving',
    folderName: folderLabel,
    scanned: total,
    total,
    addedTracks: [],
  });

  enqueuePersistChunk(true);
  await persistChain;

  onProgress?.({
    phase: 'done',
    folderName: folderLabel,
    scanned: total,
    total,
    addedTracks: [],
  });
  return tracks;
}

interface DirectoryHandleLike {
  kind: 'directory' | 'file';
  name: string;
  values?: () => AsyncIterable<DirectoryHandleLike>;
  getFile?: () => Promise<File>;
}

// ---------------- Native Capacitor Plugin Wrappers ----------------

export async function getNativeServerInfo(): Promise<{
  port: number;
  lanIp: string;
  baseUrl: string;
  lanBaseUrl: string;
  deviceName?: string;
} | null> {
  const plugin = getNativeOfflinePlugin();
  if (!plugin?.getServerInfo) return null;
  try {
    return await plugin.getServerInfo();
  } catch {
    return null;
  }
}

export async function getNativeDeviceName(): Promise<string | null> {
  const info = await getNativeServerInfo();
  return info?.deviceName?.trim() || null;
}

export function toLanProxyUrl(url: string | undefined, lanBaseUrl: string): string | undefined {
  if (!url || !lanBaseUrl) return url;
  if (/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?/i.test(url)) {
    return url.replace(/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?/i, lanBaseUrl.replace(/\/+$/, ''));
  }
  return url;
}

export async function rebindNativeProxyTracks(tracks: Track[]): Promise<Track[]> {
  if (!isCapacitorNative()) return tracks;
  const info = await getNativeServerInfo();
  if (!info?.baseUrl) return tracks;
  const localBase = info.baseUrl.replace(/\/+$/, '');
  const lanBase = (info.lanBaseUrl || '').replace(/\/+$/, '');

  return tracks.map((t) => {
    if (t.source !== 'offline') return t;
    let nextLocal = t.localObjectUrl;
    if (nextLocal && /^https?:\/\/(127\.0\.0\.1|localhost):\d+/.test(nextLocal)) {
      nextLocal = nextLocal.replace(/^https?:\/\/(127\.0\.0\.1|localhost):\d+/, localBase);
    }
    let nextLan = t.lanStreamUrl;
    if (!nextLan && nextLocal && lanBase) {
      nextLan = toLanProxyUrl(nextLocal, lanBase);
    } else if (nextLan && lanBase) {
      nextLan = nextLan.replace(/^https?:\/\/[^/]+/, lanBase);
    }
    let nextCover = t.coverUrl;
    if (nextCover && /^https?:\/\/(127\.0\.0\.1|localhost):\d+/.test(nextCover)) {
      nextCover = nextCover.replace(/^https?:\/\/(127\.0\.0\.1|localhost):\d+/, localBase);
    } else if (!nextCover && nextLocal?.includes('/local?id=')) {
      nextCover = nextLocal.replace('/local?id=', '/cover?id=');
    }
    let nextLanCover = t.lanCoverUrl;
    if (!nextLanCover && nextCover && lanBase) {
      nextLanCover = toLanProxyUrl(nextCover, lanBase);
    } else if (nextLanCover && lanBase) {
      nextLanCover = nextLanCover.replace(/^https?:\/\/[^/]+/, lanBase);
    }
    return {
      ...t,
      localObjectUrl: nextLocal,
      lanStreamUrl: nextLan,
      coverUrl: nextCover,
      lanCoverUrl: nextLanCover,
    };
  });
}

function mapNativeItemsToTracks(
  items: Array<{
    id: string;
    title: string;
    artist: string;
    album: string;
    folderName?: string;
    duration: number;
    format: string;
    fileName: string;
    fileSize: number;
    localObjectUrl: string;
    lanStreamUrl?: string;
    coverUrl?: string;
    lanCoverUrl?: string;
    sampleRate?: number;
    bitDepth?: number;
    bitrateKbps?: number;
    isLossless?: boolean;
    lyrics?: string;
  }>,
  lanBaseUrl: string
): Track[] {
  const now = new Date().toISOString();
  return items.map((item) => {
    const folderName =
      fixMojibakeText(item.folderName) || fixMojibakeText(item.album) || 'Bộ nhớ điện thoại';
    return {
      id: item.id,
      title: fixMojibakeText(item.title) || item.fileName,
      artist: fixMojibakeText(item.artist) || 'Nghệ sĩ chưa xác định',
      album: fixMojibakeText(item.album) || folderName,
      folderName,
      duration: Number(item.duration) || 0,
    format: item.format || 'AUDIO',
    fileName: item.fileName,
    fileSize: Number(item.fileSize) || 0,
    source: 'offline',
    localObjectUrl: item.localObjectUrl,
    lanStreamUrl: item.lanStreamUrl || toLanProxyUrl(item.localObjectUrl, lanBaseUrl),
    coverUrl: item.coverUrl,
    lanCoverUrl: item.lanCoverUrl || toLanProxyUrl(item.coverUrl, lanBaseUrl),
    sampleRate: item.sampleRate && item.sampleRate > 0 ? Number(item.sampleRate) : undefined,
    bitDepth: item.bitDepth && item.bitDepth > 0 ? Number(item.bitDepth) : undefined,
    bitrateKbps: item.bitrateKbps && item.bitrateKbps > 0 ? Number(item.bitrateKbps) : undefined,
    isLossless: typeof item.isLossless === 'boolean' ? item.isLossless : undefined,
    lyrics: item.lyrics || undefined,
    createdAt: now,
    updatedAt: now,
  };
  });
}

export async function scanNativeOfflineLibrary(
  onProgress?: (progress: OfflineScanProgress) => void
): Promise<{
  tracks: Track[];
  folderName: string;
  needsPermission?: boolean;
  message?: string;
}> {
  const plugin = getNativeOfflinePlugin();
  if (!plugin) {
    throw new Error('NATIVE_PLUGIN_UNAVAILABLE');
  }

  const info = await getNativeServerInfo().catch(() => null);
  const lanBase = info?.lanBaseUrl || '';
  let removeHandle: { remove: () => Promise<void> | void } | null = null;
  let streamedAny = false;

  if (plugin.addListener && onProgress) {
    try {
      removeHandle = await plugin.addListener('offlineScanProgress', (ev) => {
        const batch = Array.isArray(ev.batchTracks)
          ? mapNativeItemsToTracks(ev.batchTracks, lanBase)
          : [];
        if (batch.length > 0) streamedAny = true;
        onProgress({
          phase: 'scanning',
          folderName: ev.folderName || 'Bộ nhớ điện thoại',
          scanned: Number(ev.scanned) || batch.length,
          total: Number(ev.total) || Number(ev.scanned) || batch.length,
          currentFileName: ev.currentFileName,
          addedTracks: batch,
        });
      });
    } catch {
      // Ignore if listener unsupported
    }
  }

  try {
    const res = await plugin.scanOfflineMusic();
    const mapped = mapNativeItemsToTracks(res.tracks || [], lanBase);
    if (!streamedAny && mapped.length > 0) {
      onProgress?.({
        phase: 'scanning',
        folderName: res.folderName || 'Bộ nhớ điện thoại',
        scanned: mapped.length,
        total: mapped.length,
        addedTracks: mapped,
      });
    }
    if (mapped.length > 0) {
      onProgress?.({
        phase: 'saving',
        folderName: res.folderName || 'Bộ nhớ điện thoại',
        scanned: mapped.length,
        total: mapped.length,
        addedTracks: [],
      });
      await saveOfflineTracksToIdb(mapped.map((track) => ({ track })));
    }
    onProgress?.({
      phase: 'done',
      folderName: res.folderName || 'Bộ nhớ điện thoại',
      scanned: mapped.length,
      total: mapped.length,
      addedTracks: [],
    });
    return {
      tracks: mapped,
      folderName: res.folderName || 'Bộ nhớ điện thoại',
      needsPermission: res.needsPermission,
      message: res.message,
    };
  } finally {
    try {
      await removeHandle?.remove();
    } catch {
      // ignore
    }
  }
}

export async function pickNativeOfflineFolder(
  onProgress?: (progress: OfflineScanProgress) => void
): Promise<{
  tracks: Track[];
  folderName: string;
  canceled?: boolean;
}> {
  const plugin = getNativeOfflinePlugin();
  if (!plugin) {
    throw new Error('NATIVE_PLUGIN_UNAVAILABLE');
  }

  const info = await getNativeServerInfo().catch(() => null);
  const lanBase = info?.lanBaseUrl || '';
  let removeHandle: { remove: () => Promise<void> | void } | null = null;
  let streamedAny = false;

  if (plugin.addListener && onProgress) {
    try {
      removeHandle = await plugin.addListener('offlineScanProgress', (ev) => {
        const batch = Array.isArray(ev.batchTracks)
          ? mapNativeItemsToTracks(ev.batchTracks, lanBase)
          : [];
        if (batch.length > 0) streamedAny = true;
        onProgress({
          phase: 'scanning',
          folderName: ev.folderName || 'Thư mục đã chọn',
          scanned: Number(ev.scanned) || batch.length,
          total: Number(ev.total) || Number(ev.scanned) || batch.length,
          currentFileName: ev.currentFileName,
          addedTracks: batch,
        });
      });
    } catch {
      // Ignore
    }
  }

  try {
    const res = await plugin.pickFolderAndScan();
    const mapped = mapNativeItemsToTracks(res.tracks || [], lanBase);
    if (!streamedAny && mapped.length > 0) {
      onProgress?.({
        phase: 'scanning',
        folderName: res.folderName || 'Thư mục đã chọn',
        scanned: mapped.length,
        total: mapped.length,
        addedTracks: mapped,
      });
    }
    if (mapped.length > 0) {
      await saveOfflineTracksToIdb(mapped.map((track) => ({ track })));
    }
    onProgress?.({
      phase: 'done',
      folderName: res.folderName || 'Thư mục đã chọn',
      scanned: mapped.length,
      total: mapped.length,
      addedTracks: [],
    });
    return {
      tracks: mapped,
      folderName: res.folderName || 'Thư mục đã chọn',
      canceled: res.canceled,
    };
  } finally {
    try {
      await removeHandle?.remove();
    } catch {
      // ignore
    }
  }
}

let lastBrowserDirectoryHandle: DirectoryHandleLike | null = null;

async function collectFromDirectoryHandle(
  rootHandle: DirectoryHandleLike,
  onProgress?: (progress: OfflineScanProgress) => void
): Promise<{ tracks: Track[]; folderName: string }> {
  const folderLabel = rootHandle.name || 'Thư mục nhạc';
  const collectedFiles: File[] = [];
  const folderByFile = new WeakMap<File, string>();

  const walk = async (dir: DirectoryHandleLike, depth = 0, currentFolder = folderLabel) => {
    if (depth > 4 || !dir.values) return;
    const activeFolder = dir.name || currentFolder || folderLabel;
    for await (const entry of dir.values()) {
      if (entry.kind === 'file' && entry.getFile && isAudioFile(entry.name)) {
        const file = await entry.getFile();
        folderByFile.set(file, activeFolder);
        collectedFiles.push(file);
        if (collectedFiles.length % 15 === 0) {
          onProgress?.({
            phase: 'discovering',
            folderName: folderLabel,
            scanned: collectedFiles.length,
            total: collectedFiles.length,
            currentFileName: entry.name,
            addedTracks: [],
          });
        }
      } else if (entry.kind === 'directory') {
        await walk(entry, depth + 1, entry.name || activeFolder);
      }
    }
  };

  onProgress?.({
    phase: 'discovering',
    folderName: folderLabel,
    scanned: 0,
    total: 0,
    addedTracks: [],
  });
  await walk(rootHandle, 0, folderLabel);
  const tracks = await filesToOfflineTracks(
    collectedFiles,
    folderLabel,
    onProgress,
    folderByFile
  );
  return { tracks, folderName: folderLabel };
}

export async function scanDirectoryWithPicker(
  onProgress?: (progress: OfflineScanProgress) => void
): Promise<{
  tracks: Track[];
  folderName: string;
}> {
  if (hasNativeOfflineScanner()) {
    const res = await scanNativeOfflineLibrary(onProgress);
    if (res.needsPermission || res.tracks.length === 0) {
      const picked = await pickNativeOfflineFolder(onProgress);
      if (!picked.canceled) {
        return { tracks: picked.tracks, folderName: picked.folderName };
      }
    }
    return { tracks: res.tracks, folderName: res.folderName };
  }

  const pickerFn = (
    window as unknown as {
      showDirectoryPicker?: (opts?: {
        id?: string;
        mode?: 'read';
        startIn?: string;
      }) => Promise<DirectoryHandleLike>;
    }
  ).showDirectoryPicker;

  if (!pickerFn) {
    throw new Error('UNSUPPORTED');
  }

  const rootHandle = await pickerFn({
    id: 'tnhac-downloads',
    mode: 'read',
    startIn: 'music',
  });
  lastBrowserDirectoryHandle = rootHandle;
  return collectFromDirectoryHandle(rootHandle, onProgress);
}

export async function refreshOfflineTracksLibrary(
  onProgress?: (progress: OfflineScanProgress) => void
): Promise<{
  tracks: Track[];
  folderName: string;
  replacedAll: boolean;
}> {
  if (hasNativeOfflineScanner()) {
    const res = await scanNativeOfflineLibrary(onProgress);
    return {
      tracks: res.tracks,
      folderName: res.folderName || 'Bộ nhớ điện thoại',
      replacedAll: !res.needsPermission && res.tracks.length > 0,
    };
  }

  if (lastBrowserDirectoryHandle) {
    try {
      const res = await collectFromDirectoryHandle(lastBrowserDirectoryHandle, onProgress);
      return {
        tracks: res.tracks,
        folderName: res.folderName,
        replacedAll: true,
      };
    } catch {
      lastBrowserDirectoryHandle = null;
    }
  }

  const saved = await loadOfflineTracksFromIdb();
  return {
    tracks: saved,
    folderName: 'Bộ nhớ đệm',
    replacedAll: false,
  };
}

export async function discoverNativeCastDevices(timeoutMs = 2800): Promise<NativeCastDevice[]> {
  const plugin = getNativeOfflinePlugin();
  if (!plugin?.discoverCastDevices) {
    throw new Error('NATIVE_CAST_UNAVAILABLE');
  }
  const res = await plugin.discoverCastDevices({ timeoutMs });
  return Array.isArray(res.devices) ? res.devices : [];
}

export async function castToNativeChromecast(opts: {
  routeId: string;
  id?: string;
  deviceId?: string;
  deviceName?: string;
  streamUrl: string;
  title: string;
  artist: string;
  album?: string;
  coverUrl?: string;
  mimeType?: string;
  startTimeSec?: number;
}): Promise<{ ok: boolean; deviceName?: string }> {
  const plugin = getNativeOfflinePlugin();
  if (!plugin?.castToChromecast) {
    throw new Error('NATIVE_CAST_UNAVAILABLE');
  }
  return plugin.castToChromecast(opts);
}

export async function openNativeCastChooserDialog(opts: {
  streamUrl: string;
  title: string;
  artist: string;
  album?: string;
  coverUrl?: string;
  mimeType?: string;
  startTimeSec?: number;
}): Promise<{ ok: boolean; deviceName?: string }> {
  const plugin = getNativeOfflinePlugin();
  if (!plugin?.openCastChooserDialog) {
    throw new Error('NATIVE_CAST_UNAVAILABLE');
  }
  return plugin.openCastChooserDialog(opts);
}

export async function nativeCastControl(opts: {
  action: 'play' | 'pause' | 'resume' | 'stop' | 'seek' | 'volume' | 'mute';
  seekSec?: number;
  volume?: number;
  muted?: boolean;
}): Promise<{ ok: boolean }> {
  const plugin = getNativeOfflinePlugin();
  if (!plugin?.castControl) {
    throw new Error('NATIVE_CAST_UNAVAILABLE');
  }
  return plugin.castControl(opts);
}

export async function disconnectNativeCast(): Promise<void> {
  const plugin = getNativeOfflinePlugin();
  if (!plugin?.disconnectCast) return;
  try {
    await plugin.disconnectCast();
  } catch {
    // ignore
  }
}

export async function getNativeCastStatus(): Promise<NativeCastStatus | null> {
  const plugin = getNativeOfflinePlugin();
  if (!plugin?.getCastStatus) return null;
  try {
    return await plugin.getCastStatus();
  } catch {
    return null;
  }
}

export async function addNativeCastListener(
  cb: (status: NativeCastStatus) => void
): Promise<() => void> {
  const plugin = getNativeOfflinePlugin();
  if (!plugin?.addListener) return () => {};
  try {
    const handle = await plugin.addListener('castStatusChanged', (ev) => {
      cb({
        isConnected: Boolean(ev.isConnected),
        state: ev.state || 'unknown',
        idleReason: ev.idleReason || 'none',
        deviceName: ev.deviceName,
        deviceId: ev.deviceId,
        ip: ev.ip,
        volume: ev.volume,
        muted: ev.muted,
        positionSec: ev.positionSec,
        durationSec: ev.durationSec,
        mediaSessionId: ev.mediaSessionId,
      });
    });
    return () => {
      try {
        void handle.remove();
      } catch {
        // ignore
      }
    };
  } catch {
    return () => {};
  }
}

export async function getNativeDiscoveredCastDevices(): Promise<NativeCastDevice[]> {
  const plugin = getNativeOfflinePlugin();
  if (!plugin?.getDiscoveredCastDevices) return [];
  try {
    const res = await plugin.getDiscoveredCastDevices();
    return Array.isArray(res?.devices) ? res.devices : [];
  } catch {
    return [];
  }
}

export async function addNativeCastDevicesListener(
  cb: (devices: NativeCastDevice[]) => void
): Promise<() => void> {
  const plugin = getNativeOfflinePlugin();
  if (!plugin?.addListener) return () => {};
  try {
    const handle = await plugin.addListener('castDevicesUpdated', (ev) => {
      cb(Array.isArray(ev.devices) ? ev.devices : []);
    });
    return () => {
      try {
        void handle.remove();
      } catch {
        // ignore
      }
    };
  } catch {
    return () => {};
  }
}

// ---------------- Native Wi-Fi LAN Sync Wrappers (Zero Server URL) ----------------

export async function discoverNativeLanSyncRooms(timeoutMs = 1500): Promise<{
  rooms: NativeLanSyncRoomInfo[];
  serverUrls: string[];
}> {
  const plugin = getNativeOfflinePlugin();
  if (!plugin?.discoverLanSyncRooms) {
    return { rooms: [], serverUrls: [] };
  }
  try {
    const res = await plugin.discoverLanSyncRooms({ timeoutMs });
    return {
      rooms: Array.isArray(res.rooms) ? res.rooms : [],
      serverUrls: Array.isArray(res.serverUrls) ? res.serverUrls : [],
    };
  } catch {
    return { rooms: [], serverUrls: [] };
  }
}

export async function startNativeLanSyncRoom(opts: {
  roomCode: string;
  hostName: string;
  clientId: string;
}): Promise<{
  ok: boolean;
  roomCode: string;
  hostUrl: string;
  lanIp: string;
  port: number;
} | null> {
  const plugin = getNativeOfflinePlugin();
  if (!plugin?.startLanSyncRoom) return null;
  try {
    return await plugin.startLanSyncRoom(opts);
  } catch {
    return null;
  }
}

export async function stopNativeLanSyncRoom(): Promise<void> {
  const plugin = getNativeOfflinePlugin();
  if (!plugin?.stopLanSyncRoom) return;
  try {
    await plugin.stopLanSyncRoom();
  } catch {
    // ignore
  }
}

export async function setNativeBackgroundPlaybackState(opts: {
  playing: boolean;
  keepServerAlive?: boolean;
  casting?: boolean;
  title: string;
  artist: string;
  album?: string;
  coverUrl?: string;
  durationSec?: number;
  positionSec?: number;
}): Promise<void> {
  const plugin = getNativeOfflinePlugin();
  if (!plugin?.setBackgroundPlaybackState) return;
  try {
    await plugin.setBackgroundPlaybackState(opts);
  } catch {
    // ignore
  }
}

export async function updateNativeWidgetLyrics(opts: {
  title: string;
  artist: string;
  playing: boolean;
  prev: string;
  current: string;
  next: string;
  next2?: string;
  activeStart?: number;
  activeEnd?: number;
}): Promise<void> {
  const plugin = getNativeOfflinePlugin();
  if (!plugin?.updateWidgetLyrics) return;
  try {
    await plugin.updateWidgetLyrics(opts);
  } catch {
    // ignore
  }
}

export async function addNativeMediaControlListener(
  cb: (action: string, seekSec?: number) => void
): Promise<() => void> {
  const plugin = getNativeOfflinePlugin();
  if (!plugin?.addListener) return () => {};
  try {
    const handle = await plugin.addListener('mediaControlAction', (ev) => {
      if (ev.action) {
        cb(ev.action, ev.seekSec);
      }
    });
    return () => {
      try {
        Promise.resolve(handle.remove()).catch(() => {});
      } catch {
        // ignore
      }
    };
  } catch {
    return () => {};
  }
}

export async function consumeNativePendingWidgetAction(): Promise<'play' | 'next' | 'prev' | null> {
  const plugin = getNativeOfflinePlugin();
  if (!plugin?.consumePendingWidgetAction) return null;
  try {
    const res = await plugin.consumePendingWidgetAction();
    const act = res?.action;
    if (act === 'play' || act === 'next' || act === 'prev') {
      return act;
    }
    return null;
  } catch {
    return null;
  }
}

export async function getNativeSystemVolume(): Promise<SystemVolumeInfo | null> {
  const plugin = getNativeOfflinePlugin();
  if (!plugin?.getSystemVolume) return null;
  try {
    return await plugin.getSystemVolume();
  } catch {
    return null;
  }
}

export async function setNativeSystemVolume(
  volume: number,
  showUi = false
): Promise<SystemVolumeInfo | null> {
  const plugin = getNativeOfflinePlugin();
  if (!plugin?.setSystemVolume) return null;
  try {
    return await plugin.setSystemVolume({
      volume: Math.max(0, Math.min(1, volume)),
      showUi,
    });
  } catch {
    return null;
  }
}

export async function addNativeVolumeChangeListener(
  cb: (info: SystemVolumeInfo) => void
): Promise<() => void> {
  const plugin = getNativeOfflinePlugin();
  if (!plugin?.addListener) return () => {};
  try {
    const handle = await plugin.addListener('systemVolumeChanged', (ev) => {
      if (typeof ev.volume === 'number') {
        cb({
          volume: ev.volume,
          currentStep: Number(ev.currentStep) || 0,
          maxStep: Math.max(1, Number(ev.maxStep) || 15),
          minStep: typeof ev.minStep === 'number' ? ev.minStep : 0,
          isMuted: typeof ev.isMuted === 'boolean' ? ev.isMuted : undefined,
          isBluetooth: Boolean(ev.isBluetooth),
          deviceName: ev.deviceName,
        });
      }
    });
    return () => {
      try {
        Promise.resolve(handle.remove()).catch(() => {});
      } catch {
        // ignore
      }
    };
  } catch {
    return () => {};
  }
}

export async function readNativeLrcFile(opts: {
  fileName?: string;
  title?: string;
  artist?: string;
}): Promise<string | null> {
  const plugin = getNativeOfflinePlugin();
  if (!plugin?.readLrcFile) return null;
  try {
    const res = await plugin.readLrcFile(opts);
    return res?.found && res.content ? res.content : null;
  } catch {
    return null;
  }
}

export async function saveNativeLrcFile(opts: {
  fileName?: string;
  title?: string;
  artist?: string;
  content: string;
}): Promise<{ ok: boolean; fileName?: string; path?: string } | null> {
  const plugin = getNativeOfflinePlugin();
  if (!plugin?.saveLrcFile) return null;
  try {
    return await plugin.saveLrcFile(opts);
  } catch {
    return null;
  }
}

export async function deleteNativeLrcFile(opts: {
  fileName?: string;
  title?: string;
  artist?: string;
}): Promise<boolean> {
  const plugin = getNativeOfflinePlugin();
  if (!plugin?.deleteLrcFile) return false;
  try {
    const res = await plugin.deleteLrcFile(opts);
    return Boolean(res?.ok);
  } catch {
    return false;
  }
}

export async function exitNativeApp(): Promise<boolean> {
  const plugin = getNativeOfflinePlugin();
  if (!plugin?.exitApp) return false;
  try {
    const res = await plugin.exitApp();
    return Boolean(res?.ok);
  } catch {
    return false;
  }
}

export function triggerNativeVibration(
  pattern: number | number[],
  amplitude = 200
): boolean {
  const plugin = getNativeOfflinePlugin();
  if (!plugin?.vibratePattern) return false;
  const normalized = (Array.isArray(pattern) ? pattern : [pattern]).map((v) =>
    Math.max(0, Math.round(Number(v) || 0))
  );
  if (normalized.length === 0) return false;
  void plugin.vibratePattern({ pattern: normalized, amplitude }).catch(() => {});
  return true;
}

export function normalizeHttpsUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  if (/^https:\/\//i.test(trimmed)) return trimmed;
  if (/^http:\/\//i.test(trimmed)) return `https://${trimmed.slice(7)}`;
  return `https://${trimmed.replace(/^\/+/, '')}`;
}

export async function openNativeExternalUrl(rawUrl: string): Promise<boolean> {
  const safeUrl = normalizeHttpsUrl(rawUrl);
  if (!safeUrl) return false;
  const plugin = getNativeOfflinePlugin();
  if (!plugin?.openExternalUrl) return false;
  try {
    const res = await plugin.openExternalUrl({ url: safeUrl });
    return Boolean(res?.ok);
  } catch {
    return false;
  }
}

