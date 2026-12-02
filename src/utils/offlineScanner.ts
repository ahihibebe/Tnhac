import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import type { Track } from '../types/music';

const AUDIO_EXTS = new Set(['mp3', 'flac', 'wav', 'ogg', 'm4a', 'aac', 'webm', 'opus']);
const IGNORED_DIRS = new Set(['android', '.thumbnails', '.trash', '.git', 'node_modules']);

const OFFLINE_IDB_NAME = 'tnhac_offline_cache_v1';
const OFFLINE_IDB_FILES_STORE = 'files';
const OFFLINE_IDB_HANDLES_STORE = 'handles';
const LAST_DIR_HANDLE_KEY = 'lastDirectory';

export type OfflineScanProgressCallback = (
  batchTracks: Track[],
  info: { totalFound: number; latestTitle: string }
) => void;

interface NativeOfflineTrackItem {
  id: string;
  title?: string;
  artist?: string;
  album?: string;
  duration?: number;
  format?: string;
  fileName: string;
  fileSize?: number;
  filePath?: string;
  contentUri?: string;
  streamUrl?: string;
  coverUrl?: string;
  coverUri?: string;
  folderName?: string;
  createdAt?: number;
}

export interface NativeProxyInfo {
  port: number;
  token: string;
  baseUrl: string;
  lanIp?: string;
  lanBaseUrl?: string;
  deviceName?: string;
}

export interface DlnaDeviceNative {
  id: string;
  friendlyName: string;
  manufacturer?: string;
  modelName?: string;
  locationUrl: string;
  host: string;
  avTransportControlUrl: string;
  renderingControlUrl?: string;
}

interface ScanProgressEvent {
  tracks?: NativeOfflineTrackItem[];
  totalFound?: number;
  port?: number;
  token?: string;
}

interface OfflineMusicPluginInterface {
  getServerInfo(): Promise<NativeProxyInfo>;
  openCastSettings(): Promise<{ opened?: boolean }>;
  discoverDlnaDevices(): Promise<{ devices?: DlnaDeviceNative[] }>;
  probeDlnaDevice(options: { address: string }): Promise<{ device?: DlnaDeviceNative }>;
  dlnaPlayMedia(options: {
    avTransportControlUrl: string;
    audioUrl: string;
    title: string;
    artist: string;
    album?: string;
    coverUrl?: string;
    mimeType?: string;
  }): Promise<{ ok?: boolean }>;
  dlnaControl(options: {
    action: 'play' | 'pause' | 'stop' | 'setVolume';
    avTransportControlUrl?: string;
    renderingControlUrl?: string;
    volume?: number;
  }): Promise<{ ok?: boolean }>;
  pickAndScanFolder(): Promise<{
    tracks: NativeOfflineTrackItem[];
    totalCount?: number;
    folderName?: string;
    port?: number;
    token?: string;
  }>;
  scanAllAudio(): Promise<{
    tracks: NativeOfflineTrackItem[];
    totalCount?: number;
    downloadsCount?: number;
    port?: number;
    token?: string;
  }>;
  addListener(
    eventName: 'scanProgress',
    listenerFunc: (event: ScanProgressEvent) => void
  ): Promise<PluginListenerHandle>;
}

const OfflineMusicPlugin = registerPlugin<OfflineMusicPluginInterface>('OfflineMusic');

let cachedNativeProxyInfo: NativeProxyInfo | null = null;

export function getCachedNativeProxyInfo(): NativeProxyInfo | null {
  return cachedNativeProxyInfo;
}

export async function ensureNativeAudioProxyInfo(): Promise<NativeProxyInfo | null> {
  if (!Capacitor.isNativePlatform()) return null;
  if (
    cachedNativeProxyInfo &&
    cachedNativeProxyInfo.port > 0 &&
    cachedNativeProxyInfo.token &&
    cachedNativeProxyInfo.lanBaseUrl
  ) {
    return cachedNativeProxyInfo;
  }
  try {
    const info = await OfflineMusicPlugin.getServerInfo();
    if (info && info.port > 0 && info.token) {
      cachedNativeProxyInfo = info;
      return info;
    }
  } catch {
    return cachedNativeProxyInfo;
  }
  return cachedNativeProxyInfo;
}

export async function getNativeDeviceName(): Promise<string | null> {
  if (!Capacitor.isNativePlatform()) return null;
  if (cachedNativeProxyInfo?.deviceName) {
    return cachedNativeProxyInfo.deviceName;
  }
  const info = await ensureNativeAudioProxyInfo();
  return info?.deviceName?.trim() || null;
}

export function rebindNativeProxyUrl(
  url: string | undefined,
  proxyInfo: NativeProxyInfo | null
): string | undefined {
  if (!url || !proxyInfo || !proxyInfo.port || !proxyInfo.token) return url;
  if (!url.startsWith('http://127.0.0.1:')) return url;
  try {
    const parsed = new URL(url);
    if (parsed.pathname !== '/local' && parsed.pathname !== '/b2') {
      return url;
    }
    parsed.port = String(proxyInfo.port);
    parsed.searchParams.set('token', proxyInfo.token);
    return parsed.toString();
  } catch {
    return url;
  }
}

export function toLanProxyUrl(
  url: string | undefined,
  proxyInfo: NativeProxyInfo | null
): string | undefined {
  if (!url || !proxyInfo?.lanBaseUrl) return url;
  const rebound = rebindNativeProxyUrl(url, proxyInfo) || url;
  if (!rebound.startsWith('http://127.0.0.1:')) return rebound;
  try {
    const parsed = new URL(rebound);
    return `${proxyInfo.lanBaseUrl}${parsed.pathname}${parsed.search}`;
  } catch {
    return rebound;
  }
}

export function rebindNativeProxyTracks(
  tracks: Track[],
  proxyInfo: NativeProxyInfo | null
): Track[] {
  if (!proxyInfo || tracks.length === 0) return tracks;
  let changed = false;
  const next = tracks.map((track) => {
    if (track.source !== 'offline') return track;
    const nextAudio = rebindNativeProxyUrl(track.localObjectUrl, proxyInfo);
    const nextCover = rebindNativeProxyUrl(track.coverUrl, proxyInfo);
    if (nextAudio === track.localObjectUrl && nextCover === track.coverUrl) {
      return track;
    }
    changed = true;
    return {
      ...track,
      localObjectUrl: nextAudio,
      coverUrl: nextCover,
    };
  });
  return changed ? next : tracks;
}

export function buildNativeB2ProxyUrl(params: {
  url: string;
  authorizationToken: string;
  mimeType: string;
  preferLan?: boolean;
}): string | null {
  if (!Capacitor.isNativePlatform() || !cachedNativeProxyInfo) return null;
  const { baseUrl, lanBaseUrl, token } = cachedNativeProxyInfo;
  const origin = params.preferLan && lanBaseUrl ? lanBaseUrl : baseUrl;
  if (!origin || !token) return null;
  return `${origin}/b2?token=${encodeURIComponent(token)}&url=${encodeURIComponent(
    params.url
  )}&auth=${encodeURIComponent(params.authorizationToken)}&mime=${encodeURIComponent(
    params.mimeType
  )}`;
}

export async function openNativeCastSettings(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return false;
  try {
    const res = await OfflineMusicPlugin.openCastSettings();
    return Boolean(res?.opened);
  } catch {
    return false;
  }
}

export async function discoverDlnaNative(): Promise<DlnaDeviceNative[]> {
  if (!Capacitor.isNativePlatform()) return [];
  const res = await OfflineMusicPlugin.discoverDlnaDevices();
  return Array.isArray(res?.devices) ? res.devices : [];
}

export async function probeDlnaNative(address: string): Promise<DlnaDeviceNative | null> {
  if (!Capacitor.isNativePlatform()) return null;
  const res = await OfflineMusicPlugin.probeDlnaDevice({ address });
  return res?.device || null;
}

export async function dlnaPlayNative(params: {
  avTransportControlUrl: string;
  audioUrl: string;
  title: string;
  artist: string;
  album?: string;
  coverUrl?: string;
  mimeType?: string;
}): Promise<void> {
  if (!Capacitor.isNativePlatform()) {
    throw new Error('NATIVE_ONLY');
  }
  await OfflineMusicPlugin.dlnaPlayMedia(params);
}

export async function dlnaControlNative(params: {
  action: 'play' | 'pause' | 'stop' | 'setVolume';
  avTransportControlUrl?: string;
  renderingControlUrl?: string;
  volume?: number;
}): Promise<void> {
  if (!Capacitor.isNativePlatform()) {
    throw new Error('NATIVE_ONLY');
  }
  await OfflineMusicPlugin.dlnaControl(params);
}

export function isAudioFile(fileName: string): boolean {
  const ext = fileName.split('.').pop()?.toLowerCase() || '';
  return AUDIO_EXTS.has(ext);
}

export function getOfflineTrackKey(track: Pick<Track, 'fileName' | 'fileSize'>): string {
  return `${track.fileName}:${track.fileSize}`;
}

function parseNameAndArtist(fileName: string): { title: string; artist: string } {
  const base = fileName.replace(/\.[^.]+$/, '');
  const parts = base.split(' - ');
  if (parts.length >= 2) {
    return {
      artist: parts[0].trim() || 'Nhạc trên máy',
      title: parts.slice(1).join(' - ').trim() || base,
    };
  }
  return {
    title: base.trim() || 'Bản nhạc Offline',
    artist: 'Nhạc trên máy',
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
  return null;
}

async function extractBrowserId3Cover(file: File): Promise<string | undefined> {
  try {
    const sliceSize = Math.min(file.size, 131072);
    const buf = await file.slice(0, sliceSize).arrayBuffer();
    const bytes = new Uint8Array(buf);
    if (bytes.length < 10) return undefined;

    if (bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) {
      const version = bytes[3];
      const tagSize =
        ((bytes[6] & 0x7f) << 21) |
        ((bytes[7] & 0x7f) << 14) |
        ((bytes[8] & 0x7f) << 7) |
        (bytes[9] & 0x7f);
      let offset = 10;
      const end = Math.min(bytes.length, 10 + tagSize);

      while (offset + 10 <= end) {
        const id = String.fromCharCode(
          bytes[offset],
          bytes[offset + 1],
          bytes[offset + 2],
          bytes[offset + 3]
        );
        if (!/^[A-Z0-9]{4}$/.test(id)) break;
        const size =
          version === 4
            ? ((bytes[offset + 4] & 0x7f) << 21) |
              ((bytes[offset + 5] & 0x7f) << 14) |
              ((bytes[offset + 6] & 0x7f) << 7) |
              (bytes[offset + 7] & 0x7f)
            : (bytes[offset + 4] << 24) |
              (bytes[offset + 5] << 16) |
              (bytes[offset + 6] << 8) |
              bytes[offset + 7];
        if (size <= 0) break;
        const payloadStart = offset + 10;
        const payloadEnd = Math.min(end, payloadStart + size);

        if (id === 'APIC' && payloadEnd - payloadStart > 6) {
          const payload = bytes.subarray(payloadStart, payloadEnd);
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
            const imgBlob = detectImageBlobFromBytes(payload.subarray(p));
            if (imgBlob) return URL.createObjectURL(imgBlob);
          }
        }
        offset = payloadStart + size;
      }
    }
  } catch {
    return undefined;
  }
  return undefined;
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
    const timer = window.setTimeout(() => finish(0), 320);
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

function extractFolderLabel(file: File, fallbackLabel: string): string {
  const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath;
  if (rel && rel.includes('/')) {
    const parts = rel.split('/').filter(Boolean);
    if (parts.length >= 2) {
      return parts.slice(0, -1).join('/');
    }
  }
  return fallbackLabel;
}

// ---------------- Web IndexedDB Persistence Helpers ----------------

function openOfflineCacheDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(OFFLINE_IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(OFFLINE_IDB_FILES_STORE)) {
          db.createObjectStore(OFFLINE_IDB_FILES_STORE, { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains(OFFLINE_IDB_HANDLES_STORE)) {
          db.createObjectStore(OFFLINE_IDB_HANDLES_STORE, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function saveOfflineFilesToCache(files: File[]): Promise<void> {
  if (Capacitor.isNativePlatform() || files.length === 0) return;
  const db = await openOfflineCacheDb();
  if (!db) return;
  try {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(OFFLINE_IDB_FILES_STORE, 'readwrite');
      const store = tx.objectStore(OFFLINE_IDB_FILES_STORE);
      for (const file of files) {
        try {
          store.put({
            key: `${file.name}:${file.size}`,
            file,
            savedAt: Date.now(),
          });
        } catch {
          // Ignore single-file serialization error
        }
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
  } catch {
    // Ignore storage quota or transaction issues
  } finally {
    db.close();
  }
}

export async function rehydrateOfflineTracksFromCache(tracks: Track[]): Promise<Track[]> {
  if (Capacitor.isNativePlatform() || tracks.length === 0) return tracks;
  const needsRestore = tracks.some(
    (t) => t.source === 'offline' && (!t.localObjectUrl || t.localObjectUrl.startsWith('blob:'))
  );
  if (!needsRestore) return tracks;

  const db = await openOfflineCacheDb();
  if (!db) return tracks;

  try {
    const fileMap = new Map<string, File>();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(OFFLINE_IDB_FILES_STORE, 'readonly');
      const store = tx.objectStore(OFFLINE_IDB_FILES_STORE);
      const req = store.getAll();
      req.onsuccess = () => {
        const rows = Array.isArray(req.result) ? req.result : [];
        for (const row of rows as Array<{ key?: string; file?: File }>) {
          if (row?.key && row?.file instanceof Blob) {
            fileMap.set(row.key, row.file as File);
          }
        }
        resolve();
      };
      req.onerror = () => resolve();
    });

    if (fileMap.size === 0) return tracks;

    let changed = false;
    const restored = tracks.map((track) => {
      if (track.source !== 'offline') return track;
      if (track.localObjectUrl && !track.localObjectUrl.startsWith('blob:')) {
        return track;
      }
      const cachedFile = fileMap.get(getOfflineTrackKey(track));
      if (!cachedFile) return track;
      changed = true;
      return {
        ...track,
        localObjectUrl: URL.createObjectURL(cachedFile),
      };
    });

    return changed ? restored : tracks;
  } catch {
    return tracks;
  } finally {
    db.close();
  }
}

export async function getOfflineTrackBlob(track: Track): Promise<Blob | null> {
  if (track.source !== 'offline') return null;

  const proxyInfo = Capacitor.isNativePlatform()
    ? cachedNativeProxyInfo || (await ensureNativeAudioProxyInfo())
    : cachedNativeProxyInfo;

  const candidates = [
    track.localObjectUrl
      ? rebindNativeProxyUrl(track.localObjectUrl, proxyInfo) || track.localObjectUrl
      : '',
    track.fallbackObjectUrl || '',
  ].filter(Boolean);

  for (const url of candidates) {
    try {
      const res = await fetch(url);
      if (res.ok) {
        const blob = await res.blob();
        if (blob.size > 0) return blob;
      }
    } catch {
      // Try next source candidate
    }
  }

  if (!Capacitor.isNativePlatform()) {
    const db = await openOfflineCacheDb();
    if (db) {
      try {
        const cached = await new Promise<Blob | null>((resolve) => {
          const tx = db.transaction(OFFLINE_IDB_FILES_STORE, 'readonly');
          const store = tx.objectStore(OFFLINE_IDB_FILES_STORE);
          const req = store.get(getOfflineTrackKey(track));
          req.onsuccess = () => {
            const row = req.result as { file?: Blob } | undefined;
            resolve(row?.file instanceof Blob ? row.file : null);
          };
          req.onerror = () => resolve(null);
        });
        if (cached && cached.size > 0) return cached;
      } catch {
        // Ignore IndexedDB lookup failure
      } finally {
        db.close();
      }
    }
  }

  return null;
}

interface DirectoryHandleLike {
  kind: 'directory' | 'file';
  name: string;
  values?: () => AsyncIterable<DirectoryHandleLike>;
  getFile?: () => Promise<File>;
  queryPermission?: (desc?: { mode?: 'read' }) => Promise<'granted' | 'denied' | 'prompt'>;
  requestPermission?: (desc?: { mode?: 'read' }) => Promise<'granted' | 'denied' | 'prompt'>;
}

async function saveLastDirectoryHandle(handle: DirectoryHandleLike): Promise<void> {
  if (Capacitor.isNativePlatform()) return;
  const db = await openOfflineCacheDb();
  if (!db) return;
  try {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(OFFLINE_IDB_HANDLES_STORE, 'readwrite');
      tx.objectStore(OFFLINE_IDB_HANDLES_STORE).put({ id: LAST_DIR_HANDLE_KEY, handle });
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Handle may not be structured-cloneable in all browsers
  } finally {
    db.close();
  }
}

async function getLastDirectoryHandle(): Promise<DirectoryHandleLike | null> {
  if (Capacitor.isNativePlatform()) return null;
  const db = await openOfflineCacheDb();
  if (!db) return null;
  try {
    return await new Promise<DirectoryHandleLike | null>((resolve) => {
      const tx = db.transaction(OFFLINE_IDB_HANDLES_STORE, 'readonly');
      const req = tx.objectStore(OFFLINE_IDB_HANDLES_STORE).get(LAST_DIR_HANDLE_KEY);
      req.onsuccess = () => {
        const res = req.result as { handle?: DirectoryHandleLike } | undefined;
        resolve(res?.handle || null);
      };
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  } finally {
    db.close();
  }
}

export async function clearOfflineCacheDB(): Promise<void> {
  if (Capacitor.isNativePlatform()) return;
  const db = await openOfflineCacheDb();
  if (!db) return;
  try {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(
        [OFFLINE_IDB_FILES_STORE, OFFLINE_IDB_HANDLES_STORE],
        'readwrite'
      );
      tx.objectStore(OFFLINE_IDB_FILES_STORE).clear();
      tx.objectStore(OFFLINE_IDB_HANDLES_STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Ignore
  } finally {
    db.close();
  }
}

async function fileToTrack(
  file: File,
  folderLabel: string,
  fastMode = false
): Promise<Track> {
  const objectUrl = URL.createObjectURL(file);
  const { title, artist } = parseNameAndArtist(file.name);
  const ext = (file.name.split('.').pop() || 'AUDIO').toUpperCase().slice(0, 6);
  const [coverUrl, duration] = fastMode
    ? [undefined, 0]
    : await Promise.all([extractBrowserId3Cover(file), probeAudioDuration(objectUrl)]);

  let bitrateKbps: number | undefined;
  if (duration > 0 && file.size > 0) {
    bitrateKbps = Math.round((file.size * 8) / (duration * 1000));
  } else if (/320/.test(file.name)) {
    bitrateKbps = 320;
  } else if (/\b128\b|128k/i.test(file.name)) {
    bitrateKbps = 128;
  }

  const now = new Date().toISOString();
  return {
    id: `offline-${crypto.randomUUID().slice(0, 8)}`,
    title,
    artist,
    album: extractFolderLabel(file, folderLabel),
    duration,
    format: ext,
    fileName: file.name,
    fileSize: file.size,
    source: 'offline',
    localObjectUrl: objectUrl,
    bitrateKbps,
    coverUrl,
    createdAt: now,
    updatedAt: now,
  };
}

export async function filesToOfflineTracks(
  files: File[],
  folderLabel = 'Thư mục trên máy',
  onProgress?: OfflineScanProgressCallback
): Promise<Track[]> {
  const audioFiles = files.filter((f) => isAudioFile(f.name));
  saveOfflineFilesToCache(audioFiles).catch(() => {});

  const tracks: Track[] = [];
  const fastMode = audioFiles.length > 24;
  const batchSize = 12;

  for (let i = 0; i < audioFiles.length; i += batchSize) {
    const batch = audioFiles.slice(i, i + batchSize);
    const parsedBatch = await Promise.all(batch.map((f) => fileToTrack(f, folderLabel, fastMode)));
    tracks.push(...parsedBatch);
    if (onProgress && parsedBatch.length > 0) {
      onProgress(parsedBatch, {
        totalFound: tracks.length,
        latestTitle: parsedBatch[parsedBatch.length - 1].title,
      });
    }
  }

  return tracks;
}

async function scanDirectoryHandle(
  rootHandle: DirectoryHandleLike,
  onProgress?: OfflineScanProgressCallback
): Promise<{ tracks: Track[]; folderName: string }> {
  const tracks: Track[] = [];
  let pending: Array<{ file: File; folder: string }> = [];
  const batchSize = 12;

  const flushPending = async () => {
    if (pending.length === 0) return;
    const chunk = pending;
    pending = [];
    saveOfflineFilesToCache(chunk.map((item) => item.file)).catch(() => {});
    const fastMode = tracks.length + chunk.length > 24;
    const parsed = await Promise.all(
      chunk.map((item) => fileToTrack(item.file, item.folder, fastMode))
    );
    tracks.push(...parsed);
    if (onProgress && parsed.length > 0) {
      onProgress(parsed, {
        totalFound: tracks.length,
        latestTitle: parsed[parsed.length - 1].title,
      });
    }
  };

  const walk = async (dir: DirectoryHandleLike, folderPath: string, depth = 0) => {
    if (depth > 10 || !dir.values) return;
    for await (const entry of dir.values()) {
      if (entry.kind === 'file' && entry.getFile && isAudioFile(entry.name)) {
        const file = await entry.getFile();
        pending.push({ file, folder: folderPath });
        if (pending.length >= batchSize) {
          await flushPending();
        }
      } else if (entry.kind === 'directory') {
        const lower = entry.name.toLowerCase();
        if (lower.startsWith('.') || IGNORED_DIRS.has(lower)) continue;
        const nextFolder = folderPath ? `${folderPath}/${entry.name}` : entry.name;
        await walk(entry, nextFolder, depth + 1);
      }
    }
  };

  const rootName = rootHandle.name || 'Download';
  await walk(rootHandle, rootName, 0);
  await flushPending();

  return { tracks, folderName: rootName };
}

export async function scanDirectoryWithPicker(
  onProgress?: OfflineScanProgressCallback
): Promise<{
  tracks: Track[];
  folderName: string;
}> {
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
    startIn: 'downloads',
  });

  saveLastDirectoryHandle(rootHandle).catch(() => {});
  return scanDirectoryHandle(rootHandle, onProgress);
}

export async function scanSavedDirectoryHandle(
  onProgress?: OfflineScanProgressCallback
): Promise<{
  tracks: Track[];
  folderName: string;
} | null> {
  const handle = await getLastDirectoryHandle();
  if (!handle) return null;
  try {
    if (handle.queryPermission) {
      let state = await handle.queryPermission({ mode: 'read' });
      if (state !== 'granted' && handle.requestPermission) {
        state = await handle.requestPermission({ mode: 'read' });
      }
      if (state !== 'granted') return null;
    }
    return await scanDirectoryHandle(handle, onProgress);
  } catch {
    return null;
  }
}

function mapNativeItemsToTracks(items: NativeOfflineTrackItem[]): Track[] {
  const tracks: Track[] = [];

  for (const item of items) {
    const primarySource = item.filePath || item.contentUri || '';
    if (!primarySource && !item.streamUrl) continue;

    const convertedPrimary = primarySource ? Capacitor.convertFileSrc(primarySource) : '';
    const convertedContent = item.contentUri ? Capacitor.convertFileSrc(item.contentUri) : '';
    const localObjectUrl = item.streamUrl || convertedPrimary;
    if (!localObjectUrl) continue;

    let fallbackObjectUrl: string | undefined;
    if (item.streamUrl && convertedPrimary && convertedPrimary !== item.streamUrl) {
      fallbackObjectUrl = convertedPrimary;
    } else if (convertedContent && convertedContent !== localObjectUrl) {
      fallbackObjectUrl = convertedContent;
    }

    const parsed = parseNameAndArtist(item.fileName || item.title || 'Nhạc trên máy');
    const cleanTitle =
      item.title && item.title.trim() && !/^\d+$/.test(item.title.trim())
        ? item.title.trim()
        : parsed.title;
    const cleanArtist =
      item.artist && item.artist.trim() && !/^<unknown>$/i.test(item.artist.trim())
        ? item.artist.trim()
        : parsed.artist;

    const ext =
      item.format?.toUpperCase().slice(0, 6) ||
      (item.fileName.split('.').pop() || 'AUDIO').toUpperCase().slice(0, 6);
    const duration = typeof item.duration === 'number' && item.duration > 0 ? item.duration : 0;
    const fileSize = typeof item.fileSize === 'number' && item.fileSize > 0 ? item.fileSize : 0;

    let bitrateKbps: number | undefined;
    if (duration > 0 && fileSize > 0) {
      bitrateKbps = Math.round((fileSize * 8) / (duration * 1000));
    } else if (/320/.test(item.fileName)) {
      bitrateKbps = 320;
    } else if (/\b128\b|128k/i.test(item.fileName)) {
      bitrateKbps = 128;
    }

    const createdIso = item.createdAt
      ? new Date(item.createdAt).toISOString()
      : new Date().toISOString();

    tracks.push({
      id: item.id || `offline-native-${crypto.randomUUID().slice(0, 8)}`,
      title: cleanTitle,
      artist: cleanArtist,
      album: item.folderName || item.album || 'Bộ nhớ thiết bị',
      duration,
      format: ext,
      fileName: item.fileName,
      fileSize,
      source: 'offline',
      localObjectUrl,
      fallbackObjectUrl,
      bitrateKbps,
      coverUrl: item.coverUrl || (item.coverUri ? Capacitor.convertFileSrc(item.coverUri) : undefined),
      createdAt: createdIso,
      updatedAt: createdIso,
    });
  }

  return tracks;
}

export async function scanAllOfflineMusicNative(
  onProgress?: OfflineScanProgressCallback
): Promise<{
  tracks: Track[];
  totalCount: number;
  downloadsCount: number;
}> {
  if (!Capacitor.isNativePlatform()) {
    throw new Error('NATIVE_ONLY');
  }

  let listenerHandle: PluginListenerHandle | null = null;
  if (onProgress) {
    try {
      listenerHandle = await OfflineMusicPlugin.addListener('scanProgress', (event) => {
        if (event?.port && event.token) {
          cachedNativeProxyInfo = {
            ...cachedNativeProxyInfo,
            port: event.port,
            token: event.token,
            baseUrl: `http://127.0.0.1:${event.port}`,
          };
        }
        const batchItems = Array.isArray(event?.tracks) ? event.tracks : [];
        const mapped = mapNativeItemsToTracks(batchItems);
        if (mapped.length > 0) {
          onProgress(mapped, {
            totalFound: event?.totalFound ?? mapped.length,
            latestTitle: mapped[mapped.length - 1].title,
          });
        }
      });
    } catch {
      listenerHandle = null;
    }
  }

  try {
    const res = await OfflineMusicPlugin.scanAllAudio();
    if (res?.port && res.token) {
      cachedNativeProxyInfo = {
        ...cachedNativeProxyInfo,
        port: res.port,
        token: res.token,
        baseUrl: `http://127.0.0.1:${res.port}`,
      };
    }
    const items = Array.isArray(res?.tracks) ? res.tracks : [];
    const tracks = mapNativeItemsToTracks(items);

    return {
      tracks,
      totalCount: res?.totalCount ?? tracks.length,
      downloadsCount: res?.downloadsCount ?? 0,
    };
  } finally {
    await listenerHandle?.remove().catch(() => {});
  }
}

export async function scanFolderNative(
  onProgress?: OfflineScanProgressCallback
): Promise<{
  tracks: Track[];
  folderName: string;
}> {
  if (!Capacitor.isNativePlatform()) {
    throw new Error('NATIVE_ONLY');
  }

  let listenerHandle: PluginListenerHandle | null = null;
  if (onProgress) {
    try {
      listenerHandle = await OfflineMusicPlugin.addListener('scanProgress', (event) => {
        if (event?.port && event.token) {
          cachedNativeProxyInfo = {
            ...cachedNativeProxyInfo,
            port: event.port,
            token: event.token,
            baseUrl: `http://127.0.0.1:${event.port}`,
          };
        }
        const batchItems = Array.isArray(event?.tracks) ? event.tracks : [];
        const mapped = mapNativeItemsToTracks(batchItems);
        if (mapped.length > 0) {
          onProgress(mapped, {
            totalFound: event?.totalFound ?? mapped.length,
            latestTitle: mapped[mapped.length - 1].title,
          });
        }
      });
    } catch {
      listenerHandle = null;
    }
  }

  try {
    const res = await OfflineMusicPlugin.pickAndScanFolder();
    if (res?.port && res.token) {
      cachedNativeProxyInfo = {
        ...cachedNativeProxyInfo,
        port: res.port,
        token: res.token,
        baseUrl: `http://127.0.0.1:${res.port}`,
      };
    }
    const items = Array.isArray(res?.tracks) ? res.tracks : [];
    return {
      tracks: mapNativeItemsToTracks(items),
      folderName: res?.folderName || 'Thư mục đã chọn',
    };
  } finally {
    await listenerHandle?.remove().catch(() => {});
  }
}
