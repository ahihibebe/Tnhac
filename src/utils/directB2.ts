import { Capacitor, CapacitorHttp } from '@capacitor/core';
import type { B2ConfigStatus, Track } from '../types/music';
import { readJsonResponse } from './api';

export interface DirectB2Credentials {
  keyId: string;
  applicationKey: string;
  bucketName: string;
  bucketId: string;
}

interface DirectB2Session {
  accountId: string;
  authorizationToken: string;
  apiUrl: string;
  downloadUrl: string;
  allowedBucketId?: string;
  allowedBucketName?: string;
  expiresAt: number;
  configHash: string;
}

interface B2FileEntry {
  fileId: string;
  fileName: string;
  contentLength: number;
  contentType: string;
  uploadTimestamp: number;
  fileInfo?: Record<string, string>;
  action?: string;
}

const DIRECT_B2_CREDS_KEY = 'tnhac_direct_b2_creds_v1';
const DIRECT_B2_CATALOG_KEY = 'tnhac_direct_b2_catalog_v1';
const DIRECT_B2_LAST_SYNC_KEY = 'tnhac_direct_b2_last_sync_v1';
const DIRECT_B2_EXTRA_BYTES_KEY = 'tnhac_direct_b2_extra_bytes_v1';
const DEFAULT_DIRECT_B2_QUOTA_GB = 10;
const CATALOG_MANIFEST_FILE = '._ttpod_catalog.json';
const AUDIO_EXTENSIONS = new Set(['mp3', 'flac', 'wav', 'ogg', 'm4a', 'aac', 'webm', 'opus']);

export const DIRECT_B2_ADMIN_TOKEN = 'direct-b2-session';

let cachedDirectSession: DirectB2Session | null = null;

async function b2Request<T = Record<string, unknown>>(
  url: string,
  options: {
    method: 'GET' | 'POST';
    headers?: Record<string, string>;
    body?: Record<string, unknown>;
  }
): Promise<{ ok: boolean; status: number; data: T | null; rawText: string }> {
  if (Capacitor.isNativePlatform()) {
    const res = await CapacitorHttp.request({
      url,
      method: options.method,
      headers: options.headers,
      ...(options.body !== undefined ? { data: options.body } : {}),
    });
    const ok = res.status >= 200 && res.status < 300;
    let parsed: T | null = null;
    let rawText = '';
    if (typeof res.data === 'string') {
      rawText = res.data;
      try {
        parsed = JSON.parse(res.data) as T;
      } catch {
        parsed = null;
      }
    } else if (res.data !== undefined && res.data !== null) {
      parsed = res.data as T;
      try {
        rawText = JSON.stringify(res.data);
      } catch {
        rawText = String(res.data);
      }
    }
    return { ok, status: res.status, data: parsed, rawText };
  }

  const res = await fetch(url, {
    method: options.method,
    headers: options.headers,
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });
  const rawText = await res.text();
  let parsed: T | null = null;
  try {
    parsed = rawText ? (JSON.parse(rawText) as T) : null;
  } catch {
    parsed = null;
  }
  return { ok: res.ok, status: res.status, data: parsed, rawText };
}

function maskValue(val: string): string {
  if (!val) return '';
  if (val.length <= 8) return `${val.slice(0, 2)}••••`;
  return `${val.slice(0, 4)}••••${val.slice(-4)}`;
}

function hashCreds(creds: DirectB2Credentials): string {
  return `${creds.keyId}:${creds.applicationKey}:${creds.bucketId}:${creds.bucketName}`;
}

export function normalizeDirectB2Credentials(creds: DirectB2Credentials): DirectB2Credentials {
  return {
    keyId: creds.keyId.replace(/\s+/g, ''),
    applicationKey: creds.applicationKey.replace(/\s+/g, ''),
    bucketName: creds.bucketName.trim(),
    bucketId: creds.bucketId.replace(/\s+/g, ''),
  };
}

export function validateDirectB2Credentials(rawCreds: DirectB2Credentials): DirectB2Credentials {
  const creds = normalizeDirectB2Credentials(rawCreds);

  if (!creds.keyId || !creds.applicationKey) {
    throw new Error('Vui lòng nhập đầy đủ Backblaze Key ID (keyID) và Application Key.');
  }

  if (/[•*]/.test(creds.keyId) || /[•*]/.test(creds.applicationKey)) {
    throw new Error(
      'Bạn đang nhập chuỗi bị che dấu (••••). Hãy dán lại đúng Key ID và Application Key gốc từ Backblaze.com.'
    );
  }

  if (/[^\x21-\x7E]/.test(creds.keyId) || /[^\x21-\x7E]/.test(creds.applicationKey)) {
    throw new Error(
      'Key ID hoặc Application Key chứa ký tự không hợp lệ (chữ có dấu hoặc ký tự đặc biệt). Hãy sao chép nguyên bản từ Backblaze.com.'
    );
  }

  const hexKeyPattern = /^[0-9a-fA-F]{10,40}$/;
  const looksLikeAppKeySecret = /^K\d{3}/i;

  if (
    looksLikeAppKeySecret.test(creds.keyId) ||
    (!hexKeyPattern.test(creds.keyId) && hexKeyPattern.test(creds.applicationKey))
  ) {
    throw new Error(
      'Bạn đã nhập ngược Key ID và Application Key. Key ID là chuỗi hex (VD: 0044xxxxxxxx0001 hoặc 12 ký tự hex), còn Application Key mới bắt đầu bằng K004... / K005...'
    );
  }

  if (!hexKeyPattern.test(creds.keyId)) {
    throw new Error(
      `Key ID không hợp lệ ("${creds.keyId}"). Ô Key ID phải nhập mã hex keyID (VD: 0044xxxxxxxx0001), KHÔNG nhập Key Name hay Tên Bucket (như "${creds.keyId}").`
    );
  }

  if (creds.bucketId && !/^[0-9a-fA-F]{12,40}$/.test(creds.bucketId)) {
    throw new Error(
      'Bucket ID không hợp lệ (phải là chuỗi hex, hoặc để trống để hệ thống tự nhận theo khóa).'
    );
  }

  return creds;
}

function encodeB2Path(fileName: string): string {
  return fileName
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

function getFormatFromFileName(fileName: string): string {
  const ext = fileName.split('.').pop()?.toUpperCase() || 'AUDIO';
  return ext.slice(0, 6);
}

function isAudioFileName(fileName: string): boolean {
  const base = fileName.split('/').pop() || fileName;
  if (base.startsWith('._')) return false;
  const ext = base.split('.').pop()?.toLowerCase() || '';
  return AUDIO_EXTENSIONS.has(ext);
}

function parseTrackTitleAndArtist(fileName: string): { title: string; artist: string } {
  const baseName = (fileName.split('/').pop() || fileName).replace(/\.[^.]+$/, '');
  const parts = baseName.split(' - ');
  if (parts.length >= 2) {
    return {
      artist: parts[0].trim() || 'Nghệ sĩ chưa rõ',
      title: parts.slice(1).join(' - ').trim() || baseName,
    };
  }
  return {
    title: baseName.trim() || 'Bài hát mới',
    artist: 'Nghệ sĩ cá nhân',
  };
}

function sanitizeB2FileName(rawName: string): string {
  const normalized = rawName
    .replace(/\\/g, '/')
    .split('/')
    .map((seg) => seg.trim())
    .filter((seg) => seg && seg !== '.' && seg !== '..')
    .join('/');
  return normalized || `track_${Date.now()}.mp3`;
}

function getMimeType(fileName: string): string {
  const ext = fileName.split('.').pop()?.toLowerCase();
  switch (ext) {
    case 'mp3':
      return 'audio/mpeg';
    case 'wav':
      return 'audio/wav';
    case 'flac':
      return 'audio/flac';
    case 'ogg':
    case 'opus':
      return 'audio/ogg';
    case 'm4a':
      return 'audio/mp4';
    case 'aac':
      return 'audio/aac';
    case 'webm':
      return 'audio/webm';
    default:
      return 'application/octet-stream';
  }
}

async function sha1Hex(buffer: ArrayBuffer): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const hashBuffer = await crypto.subtle.digest('SHA-1', buffer);
    return Array.from(new Uint8Array(hashBuffer))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  throw new Error('Thiết bị không hỗ trợ mã hóa SHA-1 (WebCrypto) để tải tệp lên Backblaze B2.');
}

export function loadDirectB2Credentials(): DirectB2Credentials | null {
  try {
    const raw = localStorage.getItem(DIRECT_B2_CREDS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DirectB2Credentials>;
    if (!parsed.keyId || !parsed.applicationKey) return null;
    return normalizeDirectB2Credentials({
      keyId: parsed.keyId,
      applicationKey: parsed.applicationKey,
      bucketName: parsed.bucketName || '',
      bucketId: parsed.bucketId || '',
    });
  } catch {
    return null;
  }
}

export function saveDirectB2Credentials(creds: DirectB2Credentials): void {
  cachedDirectSession = null;
  const normalized = normalizeDirectB2Credentials(creds);
  localStorage.setItem(DIRECT_B2_CREDS_KEY, JSON.stringify(normalized));
}

export function clearDirectB2Credentials(): void {
  cachedDirectSession = null;
  try {
    localStorage.removeItem(DIRECT_B2_CREDS_KEY);
    localStorage.removeItem(DIRECT_B2_CATALOG_KEY);
    localStorage.removeItem(DIRECT_B2_LAST_SYNC_KEY);
  } catch {
    // Ignore storage issues
  }
}

export function isDirectB2Configured(): boolean {
  return Boolean(loadDirectB2Credentials());
}

export function loadCachedDirectB2Tracks(): Track[] {
  try {
    const raw = localStorage.getItem(DIRECT_B2_CATALOG_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as Track[]) : [];
  } catch {
    return [];
  }
}

function saveCachedDirectB2Tracks(tracks: Track[]): void {
  try {
    localStorage.setItem(DIRECT_B2_CATALOG_KEY, JSON.stringify(tracks));
  } catch {
    // Ignore storage quota issues
  }
}

export function getDirectB2Status(): B2ConfigStatus {
  const creds = loadDirectB2Credentials();
  const cachedTracks = loadCachedDirectB2Tracks();
  const tracksBytes = cachedTracks.reduce((sum, t) => sum + (Number(t.fileSize) || 0), 0);
  const extraRaw = Number(localStorage.getItem(DIRECT_B2_EXTRA_BYTES_KEY) || '0');
  const extraBytes = Number.isFinite(extraRaw) && extraRaw > 0 ? extraRaw : 0;
  const totalBytes = DEFAULT_DIRECT_B2_QUOTA_GB * 1024 * 1024 * 1024;
  const usedBytes = tracksBytes + extraBytes;
  const storage = {
    totalBytes,
    usedBytes,
    remainingBytes: Math.max(0, totalBytes - usedBytes),
    quotaGb: DEFAULT_DIRECT_B2_QUOTA_GB,
    source: 'b2' as const,
  };

  if (!creds) {
    return {
      configured: false,
      hasApplicationKey: false,
      appKeyMasked: '',
      keyIdMasked: '',
      bucketName: '',
      bucketId: '',
      source: 'none',
      storage,
    };
  }
  return {
    configured: true,
    hasApplicationKey: Boolean(creds.applicationKey),
    appKeyMasked: maskValue(creds.applicationKey),
    keyIdMasked: maskValue(creds.keyId),
    bucketName: creds.bucketName || cachedDirectSession?.allowedBucketName || '',
    bucketId: creds.bucketId || cachedDirectSession?.allowedBucketId || '',
    source: 'saved',
    lastSyncedAt: localStorage.getItem(DIRECT_B2_LAST_SYNC_KEY) || undefined,
    storage,
  };
}

export async function authorizeDirectB2(rawCreds: DirectB2Credentials): Promise<DirectB2Session> {
  const creds = validateDirectB2Credentials(rawCreds);
  const cfgHash = hashCreds(creds);
  if (
    cachedDirectSession &&
    cachedDirectSession.configHash === cfgHash &&
    Date.now() < cachedDirectSession.expiresAt
  ) {
    return cachedDirectSession;
  }

  const basicAuth = btoa(`${creds.keyId}:${creds.applicationKey}`);
  const res = await b2Request<{
    accountId: string;
    authorizationToken: string;
    apiUrl: string;
    downloadUrl: string;
    code?: string;
    message?: string;
    allowed?: {
      bucketId?: string;
      bucketName?: string;
    };
  }>('https://api.backblazeb2.com/b2api/v2/b2_authorize_account', {
    method: 'GET',
    headers: {
      Authorization: `Basic ${basicAuth}`,
    },
  });

  if (!res.ok || !res.data || !res.data.authorizationToken) {
    const errCode = res.data?.code || '';
    if (res.status === 401 && errCode === 'bad_auth_token') {
      throw new Error(
        `Xác thực Backblaze B2 thất bại (401 - bad_auth_token): Sai định dạng Key ID hoặc Application Key. Hãy kiểm tra lại xem bạn có nhập nhầm Key Name, nhập ngược 2 ô hoặc thiếu ký tự hay không.`
      );
    }
    if (res.status === 401 && errCode === 'unauthorized') {
      throw new Error(
        `Xác thực Backblaze B2 thất bại (401 - unauthorized): Key ID đúng định dạng nhưng Application Key không khớp hoặc khóa đã bị thu hồi trên Backblaze.com.`
      );
    }
    throw new Error(`Xác thực Backblaze B2 thất bại (${res.status}): ${res.rawText}`);
  }

  const data = res.data;

  cachedDirectSession = {
    accountId: data.accountId,
    authorizationToken: data.authorizationToken,
    apiUrl: data.apiUrl,
    downloadUrl: data.downloadUrl,
    allowedBucketId: data.allowed?.bucketId,
    allowedBucketName: data.allowed?.bucketName,
    expiresAt: Date.now() + 10 * 60 * 60 * 1000,
    configHash: cfgHash,
  };

  return cachedDirectSession;
}

export function hasValidDirectB2Session(): boolean {
  const creds = loadDirectB2Credentials();
  if (!creds || !cachedDirectSession) return false;
  return (
    cachedDirectSession.configHash === hashCreds(creds) &&
    Date.now() < cachedDirectSession.expiresAt
  );
}

export function invalidateDirectB2Session(): void {
  cachedDirectSession = null;
}

export async function ensureDirectB2Session(forceRefresh = false): Promise<DirectB2Session | null> {
  const creds = loadDirectB2Credentials();
  if (!creds) return null;
  if (forceRefresh) {
    cachedDirectSession = null;
  }
  return authorizeDirectB2(creds);
}

async function resolveDirectBucket(creds: DirectB2Credentials): Promise<{
  session: DirectB2Session;
  bucketId: string;
  bucketName: string;
}> {
  const session = await authorizeDirectB2(creds);
  const bucketId = creds.bucketId || session.allowedBucketId || '';
  const bucketName = creds.bucketName || session.allowedBucketName || '';

  if (bucketId && bucketName) {
    return { session, bucketId, bucketName };
  }

  const res = await b2Request<{
    buckets?: Array<{ bucketId: string; bucketName: string }>;
  }>(`${session.apiUrl}/b2api/v2/b2_list_buckets`, {
    method: 'POST',
    headers: {
      Authorization: session.authorizationToken,
      'Content-Type': 'application/json',
    },
    body: {
      accountId: session.accountId,
      ...(bucketId ? { bucketId } : {}),
      ...(bucketName ? { bucketName } : {}),
    },
  });

  if (!res.ok || !res.data) {
    if (bucketId) {
      return { session, bucketId, bucketName: bucketName || 'b2-bucket' };
    }
    throw new Error(`Không thể truy vấn Bucket Backblaze B2 (${res.status}): ${res.rawText}`);
  }

  const buckets = res.data.buckets || [];
  const matched =
    buckets.find(
      (b) => (bucketId && b.bucketId === bucketId) || (bucketName && b.bucketName === bucketName)
    ) || buckets[0];

  if (!matched) {
    throw new Error('Không tìm thấy Bucket nào trên tài khoản Backblaze B2.');
  }

  return { session, bucketId: matched.bucketId, bucketName: matched.bucketName };
}

export function getDirectB2AuthorizedDownloadUrl(params: {
  fileId?: string;
  fileName?: string;
  bucketName?: string;
}): string {
  const session = cachedDirectSession;
  if (!session) return '';
  const authQuery = `Authorization=${encodeURIComponent(session.authorizationToken)}`;
  if (params.fileId) {
    return `${session.downloadUrl}/b2api/v2/b2_download_file_by_id?fileId=${encodeURIComponent(
      params.fileId
    )}&${authQuery}`;
  }
  if (params.bucketName && params.fileName) {
    return `${session.downloadUrl}/file/${encodeURIComponent(params.bucketName)}/${encodeB2Path(
      params.fileName
    )}?${authQuery}`;
  }
  return '';
}

export function resolveDirectB2TrackStreamUrl(track: Track): string {
  return getDirectB2AuthorizedDownloadUrl({
    fileId: track.b2FileId,
    fileName: track.fileName,
    bucketName: track.b2BucketName,
  });
}

export function getDirectB2StreamRequestInfo(track: Track): {
  url: string;
  authorizationToken: string;
  mimeType: string;
} | null {
  const session = cachedDirectSession;
  if (!session) return null;
  const rawUrl = track.b2FileId
    ? `${session.downloadUrl}/b2api/v2/b2_download_file_by_id?fileId=${encodeURIComponent(
        track.b2FileId
      )}`
    : track.b2BucketName && track.fileName
      ? `${session.downloadUrl}/file/${encodeURIComponent(track.b2BucketName)}/${encodeB2Path(
          track.fileName
        )}`
      : '';
  if (!rawUrl) return null;
  return {
    url: rawUrl,
    authorizationToken: session.authorizationToken,
    mimeType: getMimeType(track.fileName),
  };
}

export function resolveDirectB2TrackCoverUrl(track: Track): string | null {
  if (!track.coverUrl) return null;
  if (
    track.coverUrl.startsWith('http://') ||
    track.coverUrl.startsWith('https://') ||
    track.coverUrl.startsWith('data:') ||
    track.coverUrl.startsWith('blob:')
  ) {
    return track.coverUrl;
  }
  return null;
}

async function uploadPayloadToDirectB2(
  creds: DirectB2Credentials,
  params: {
    fileName: string;
    file: File;
    contentType: string;
    fileInfo?: Record<string, string>;
  }
): Promise<B2FileEntry> {
  const { session, bucketId } = await resolveDirectBucket(creds);

  const getUrlRes = await b2Request<{
    uploadUrl: string;
    authorizationToken: string;
  }>(`${session.apiUrl}/b2api/v2/b2_get_upload_url`, {
    method: 'POST',
    headers: {
      Authorization: session.authorizationToken,
      'Content-Type': 'application/json',
    },
    body: { bucketId },
  });

  if (!getUrlRes.ok || !getUrlRes.data) {
    throw new Error(`Không lấy được URL tải lên B2 (${getUrlRes.status}): ${getUrlRes.rawText}`);
  }

  const { uploadUrl, authorizationToken } = getUrlRes.data;

  const buffer = await params.file.arrayBuffer();
  const sha1 = await sha1Hex(buffer);

  const headers: Record<string, string> = {
    Authorization: authorizationToken,
    'X-Bz-File-Name': encodeB2Path(params.fileName),
    'Content-Type': params.contentType || 'b2/x-auto',
    'Content-Length': String(buffer.byteLength),
    'X-Bz-Content-Sha1': sha1,
  };

  if (params.fileInfo) {
    for (const [key, val] of Object.entries(params.fileInfo)) {
      if (val) {
        const cleanKey = key.replace(/[^a-zA-Z0-9_-]/g, '');
        if (cleanKey) {
          headers[`X-Bz-Info-${cleanKey}`] = encodeURIComponent(val.slice(0, 500));
        }
      }
    }
  }

  const uploadRes = await fetch(uploadUrl, {
    method: 'POST',
    headers,
    body: params.file,
  });

  if (!uploadRes.ok) {
    const errText = await uploadRes.text();
    throw new Error(`Tải tệp lên Backblaze B2 thất bại (${uploadRes.status}): ${errText}`);
  }

  return await readJsonResponse<B2FileEntry>(uploadRes);
}

async function pruneDirectFileOldVersions(
  creds: DirectB2Credentials,
  fileName: string,
  keepFileId?: string
): Promise<void> {
  const { session, bucketId } = await resolveDirectBucket(creds);
  let startFileName: string | null = fileName;
  let startFileId: string | null = null;
  let keptNewestUpload = Boolean(keepFileId);

  type B2VersionsPage = {
    files?: Array<{ fileId: string; fileName: string; action?: string }>;
    nextFileName?: string | null;
    nextFileId?: string | null;
  };

  for (let page = 0; page < 20; page += 1) {
    const res: { ok: boolean; status: number; data: B2VersionsPage | null; rawText: string } =
      await b2Request<B2VersionsPage>(`${session.apiUrl}/b2api/v2/b2_list_file_versions`, {
        method: 'POST',
        headers: {
          Authorization: session.authorizationToken,
          'Content-Type': 'application/json',
        },
        body: {
          bucketId,
          startFileName,
          ...(startFileId ? { startFileId } : {}),
          prefix: fileName,
          maxFileCount: 100,
        },
      });

    if (!res.ok || !res.data) break;
    const files = res.data.files || [];
    for (const entry of files) {
      if (entry.fileName !== fileName) continue;
      if (keepFileId && entry.fileId === keepFileId) continue;
      if (!keepFileId && !keptNewestUpload && (!entry.action || entry.action === 'upload')) {
        keptNewestUpload = true;
        continue;
      }
      await b2Request(`${session.apiUrl}/b2api/v2/b2_delete_file_version`, {
        method: 'POST',
        headers: {
          Authorization: session.authorizationToken,
          'Content-Type': 'application/json',
        },
        body: { fileId: entry.fileId, fileName: entry.fileName },
      }).catch(() => {});
    }

    if (!res.data.nextFileName || res.data.nextFileName !== fileName) break;
    startFileName = res.data.nextFileName;
    startFileId = res.data.nextFileId || null;
  }
}

function stripAuthQuery(url?: string): string {
  if (!url) return '';
  return url
    .replace(/([?&])Authorization=[^&]*(&|$)/i, (_, prefix: string, suffix: string) =>
      prefix === '?' && suffix === '&' ? '?' : ''
    )
    .replace(/[?&]$/, '');
}

function haveDirectCatalogTracksChanged(prev: Track[] | null, next: Track[]): boolean {
  if (!prev) return true;
  if (prev.length !== next.length) return true;
  const prevByFile = new Map(prev.map((t) => [t.fileName, t]));
  for (const t of next) {
    const p = prevByFile.get(t.fileName);
    if (!p) return true;
    if (
      p.id !== t.id ||
      p.title !== t.title ||
      p.artist !== t.artist ||
      p.album !== t.album ||
      p.b2FileId !== t.b2FileId ||
      p.fileSize !== t.fileSize ||
      p.lyrics !== t.lyrics ||
      stripAuthQuery(p.coverUrl) !== stripAuthQuery(t.coverUrl)
    ) {
      return true;
    }
  }
  return false;
}

async function pushDirectCatalogManifest(
  creds: DirectB2Credentials,
  tracks: Track[]
): Promise<void> {
  const b2Tracks = tracks.filter((t) => t.source === 'b2');
  const jsonText = JSON.stringify({ updatedAt: new Date().toISOString(), tracks: b2Tracks }, null, 2);
  const file = new File([jsonText], CATALOG_MANIFEST_FILE, { type: 'application/json' });
  const uploaded = await uploadPayloadToDirectB2(creds, {
    fileName: CATALOG_MANIFEST_FILE,
    file,
    contentType: 'application/json',
  });
  await pruneDirectFileOldVersions(creds, CATALOG_MANIFEST_FILE, uploaded.fileId).catch(() => {});
}

async function fetchDirectCatalogManifest(
  session: DirectB2Session,
  bucketName: string
): Promise<Track[] | null> {
  try {
    const url = `${session.downloadUrl}/file/${encodeURIComponent(bucketName)}/${encodeB2Path(
      CATALOG_MANIFEST_FILE
    )}`;
    const res = await b2Request<{ tracks?: Track[] }>(url, {
      method: 'GET',
      headers: { Authorization: session.authorizationToken },
    });
    if (!res.ok || !res.data) return null;
    return Array.isArray(res.data.tracks) ? res.data.tracks : null;
  } catch {
    return null;
  }
}

async function deleteDirectB2FileAllVersions(
  creds: DirectB2Credentials,
  params: { fileId?: string; fileName: string }
): Promise<void> {
  const { session, bucketId } = await resolveDirectBucket(creds);
  const versionsRes = await b2Request<{ files?: Array<{ fileId: string; fileName: string }> }>(
    `${session.apiUrl}/b2api/v2/b2_list_file_versions`,
    {
      method: 'POST',
      headers: {
        Authorization: session.authorizationToken,
        'Content-Type': 'application/json',
      },
      body: {
        bucketId,
        startFileName: params.fileName,
        prefix: params.fileName,
        maxFileCount: 100,
      },
    }
  );

  const deletedIds = new Set<string>();
  if (versionsRes.ok && versionsRes.data) {
    for (const entry of versionsRes.data.files || []) {
      if (entry.fileName === params.fileName) {
        const delRes = await b2Request(`${session.apiUrl}/b2api/v2/b2_delete_file_version`, {
          method: 'POST',
          headers: {
            Authorization: session.authorizationToken,
            'Content-Type': 'application/json',
          },
          body: { fileId: entry.fileId, fileName: entry.fileName },
        });
        if (delRes.ok) deletedIds.add(entry.fileId);
      }
    }
  }

  if (params.fileId && !deletedIds.has(params.fileId)) {
    const delRes = await b2Request(`${session.apiUrl}/b2api/v2/b2_delete_file_version`, {
      method: 'POST',
      headers: {
        Authorization: session.authorizationToken,
        'Content-Type': 'application/json',
      },
      body: { fileId: params.fileId, fileName: params.fileName },
    });
    if (!delRes.ok) {
      const errText = delRes.rawText;
      const alreadyGone =
        delRes.status === 404 ||
        errText.includes('file_not_present') ||
        errText.includes('not_found');
      if (!alreadyGone) {
        throw new Error(`Không thể xóa tệp trên Backblaze B2 (${delRes.status}): ${errText}`);
      }
    }
  }
}

export async function lookupItunesCoverUrl(
  title: string,
  artist: string
): Promise<string | undefined> {
  try {
    const query = [artist, title]
      .filter((s) => s && !/chưa rõ|cá nhân/i.test(s))
      .join(' ')
      .trim();
    if (!query) return undefined;
    const res = await b2Request<{
      results?: Array<{ artworkUrl100?: string }>;
    }>(`https://itunes.apple.com/search?term=${encodeURIComponent(query)}&media=music&limit=1`, {
      method: 'GET',
    });
    if (!res.ok || !res.data) return undefined;
    const art = res.data.results?.[0]?.artworkUrl100;
    return art ? art.replace(/100x100bb/, '600x600bb') : undefined;
  } catch {
    return undefined;
  }
}

export async function directB2SyncCatalog(credsOverride?: DirectB2Credentials): Promise<{
  tracks: Track[];
  b2Status: B2ConfigStatus;
  bucketName: string;
  addedCount: number;
  updatedCount: number;
}> {
  const creds = credsOverride || loadDirectB2Credentials();
  if (!creds) {
    throw new Error('Chưa cấu hình Backblaze B2.');
  }

  const { session, bucketId, bucketName } = await resolveDirectBucket(creds);
  if (credsOverride) {
    saveDirectB2Credentials({
      ...creds,
      bucketId: creds.bucketId || bucketId,
      bucketName: creds.bucketName || bucketName,
    });
  }

  const allFiles: B2FileEntry[] = [];
  let nextFileName: string | null = null;
  type B2ListPage = { files?: B2FileEntry[]; nextFileName?: string | null };
  for (let page = 0; page < 5; page += 1) {
    const res: { ok: boolean; status: number; data: B2ListPage | null; rawText: string } =
      await b2Request<B2ListPage>(`${session.apiUrl}/b2api/v2/b2_list_file_names`, {
        method: 'POST',
        headers: {
          Authorization: session.authorizationToken,
          'Content-Type': 'application/json',
        },
        body: {
          bucketId,
          maxFileCount: 500,
          ...(nextFileName ? { startFileName: nextFileName } : {}),
        },
      });

    if (!res.ok || !res.data) {
      throw new Error(`Không thể đọc danh sách tệp từ Backblaze B2 (${res.status}): ${res.rawText}`);
    }

    const data: B2ListPage = res.data;
    for (const f of data.files || []) {
      if (!f.action || f.action === 'upload') {
        allFiles.push(f);
      }
    }
    if (!data.nextFileName) break;
    nextFileName = data.nextFileName;
  }

  const [cloudManifest, cachedLocal] = await Promise.all([
    fetchDirectCatalogManifest(session, bucketName),
    Promise.resolve(loadCachedDirectB2Tracks()),
  ]);

  const existingByFileName = new Map<string, Track>();
  if (cloudManifest) {
    for (const item of cloudManifest) {
      existingByFileName.set(item.fileName, item);
    }
  }
  for (const item of cachedLocal) {
    const existing = existingByFileName.get(item.fileName);
    if (!existing || (item.updatedAt || '') >= (existing.updatedAt || '')) {
      existingByFileName.set(item.fileName, item);
    }
  }

  const imageFiles = allFiles.filter((f) => /\.(jpe?g|png|webp)$/i.test(f.fileName));
  const imageMap = new Map<string, B2FileEntry>();
  for (const img of imageFiles) {
    const key = img.fileName.replace(/\.[^.]+$/, '').toLowerCase();
    imageMap.set(key, img);
  }

  const syncedTracks: Track[] = [];
  let addedCount = 0;
  let updatedCount = 0;
  const now = new Date().toISOString();

  for (const file of allFiles) {
    if (!isAudioFileName(file.fileName)) continue;

    const existing = existingByFileName.get(file.fileName);
    const safeDecode = (val?: string) => {
      if (!val) return '';
      try {
        return decodeURIComponent(val);
      } catch {
        return val;
      }
    };
    const infoTitle = safeDecode(file.fileInfo?.title);
    const infoArtist = safeDecode(file.fileInfo?.artist);
    const infoAlbum = safeDecode(file.fileInfo?.album);
    const parsed = parseTrackTitleAndArtist(file.fileName);

    const baseKey = file.fileName.replace(/\.[^.]+$/, '').toLowerCase();
    const matchedImage = imageMap.get(baseKey);
    const matchedImageUrl = matchedImage
      ? getDirectB2AuthorizedDownloadUrl({
          fileId: matchedImage.fileId,
          fileName: matchedImage.fileName,
          bucketName,
        })
      : undefined;

    if (existing) {
      updatedCount += 1;
      syncedTracks.push({
        ...existing,
        source: 'b2',
        b2FileId: file.fileId,
        b2BucketId: bucketId,
        b2BucketName: bucketName,
        fileSize: file.contentLength || existing.fileSize,
        format: getFormatFromFileName(file.fileName),
        coverUrl:
          matchedImageUrl ||
          (existing.coverUrl && !existing.coverUrl.startsWith('/api/')
            ? existing.coverUrl
            : undefined),
        updatedAt: now,
      });
    } else {
      addedCount += 1;
      const title = infoTitle || parsed.title;
      const artist = infoArtist || parsed.artist;
      const coverUrl = matchedImageUrl || (await lookupItunesCoverUrl(title, artist));
      syncedTracks.push({
        id: `b2_${file.fileId.slice(-10)}`,
        title,
        artist,
        album: infoAlbum || bucketName || 'Backblaze B2',
        duration: 0,
        format: getFormatFromFileName(file.fileName),
        fileName: file.fileName,
        fileSize: file.contentLength,
        source: 'b2',
        b2FileId: file.fileId,
        b2BucketId: bucketId,
        b2BucketName: bucketName,
        coverUrl,
        createdAt: new Date(file.uploadTimestamp || Date.now()).toISOString(),
        updatedAt: now,
      });
    }
  }

  syncedTracks.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  saveCachedDirectB2Tracks(syncedTracks);
  const totalBucketBytes = allFiles.reduce((sum, f) => sum + (f.contentLength || 0), 0);
  const audioBytes = syncedTracks.reduce((sum, t) => sum + (t.fileSize || 0), 0);
  try {
    localStorage.setItem(
      DIRECT_B2_EXTRA_BYTES_KEY,
      String(Math.max(0, totalBucketBytes - audioBytes))
    );
  } catch {
    // Ignore storage errors
  }
  localStorage.setItem(DIRECT_B2_LAST_SYNC_KEY, now);
  if (haveDirectCatalogTracksChanged(cloudManifest, syncedTracks)) {
    await pushDirectCatalogManifest(creds, syncedTracks).catch(() => {});
  } else {
    await pruneDirectFileOldVersions(creds, CATALOG_MANIFEST_FILE).catch(() => {});
  }

  return {
    tracks: syncedTracks,
    b2Status: getDirectB2Status(),
    bucketName,
    addedCount,
    updatedCount,
  };
}

export async function directB2UploadTrack(params: {
  file: File;
  title?: string;
  artist?: string;
  album?: string;
  coverUrl?: string;
  lyrics?: string;
}): Promise<{ tracks: Track[]; b2Status: B2ConfigStatus; message: string }> {
  const creds = loadDirectB2Credentials();
  if (!creds) throw new Error('Chưa cấu hình Backblaze B2.');

  const { bucketId, bucketName } = await resolveDirectBucket(creds);
  const parsed = parseTrackTitleAndArtist(params.file.name);
  const cleanTitle = params.title?.trim() || parsed.title;
  const cleanArtist = params.artist?.trim() || parsed.artist;
  const cleanAlbum = params.album?.trim() || bucketName || 'Backblaze B2';
  const safeFileName = sanitizeB2FileName(params.file.name);

  const uploaded = await uploadPayloadToDirectB2(creds, {
    fileName: safeFileName,
    file: params.file,
    contentType: params.file.type || getMimeType(safeFileName),
    fileInfo: {
      title: cleanTitle,
      artist: cleanArtist,
      album: cleanAlbum,
    },
  });

  const resolvedCover =
    params.coverUrl?.trim() || (await lookupItunesCoverUrl(cleanTitle, cleanArtist));
  const now = new Date().toISOString();

  const current = loadCachedDirectB2Tracks().filter((t) => t.fileName !== safeFileName);
  const newTrack: Track = {
    id: `trk_${Date.now().toString(36)}`,
    title: cleanTitle,
    artist: cleanArtist,
    album: cleanAlbum,
    duration: 0,
    format: getFormatFromFileName(safeFileName),
    fileName: safeFileName,
    fileSize: params.file.size,
    source: 'b2',
    b2FileId: uploaded.fileId,
    b2BucketId: bucketId,
    b2BucketName: bucketName,
    coverUrl: resolvedCover,
    lyrics: params.lyrics?.trim() || undefined,
    createdAt: now,
    updatedAt: now,
  };

  const nextTracks = [newTrack, ...current];
  saveCachedDirectB2Tracks(nextTracks);
  localStorage.setItem(DIRECT_B2_LAST_SYNC_KEY, now);
  await pushDirectCatalogManifest(creds, nextTracks).catch(() => {});

  return {
    tracks: nextTracks,
    b2Status: getDirectB2Status(),
    message: `Đã tải "${cleanTitle}" lên Backblaze B2 (${bucketName}).`,
  };
}

export async function directB2UpdateTrack(
  track: Track,
  updates: {
    title: string;
    artist: string;
    album: string;
    fileName: string;
    coverUrl: string;
    lyrics: string;
  }
): Promise<{ tracks: Track[]; b2Status: B2ConfigStatus; message: string }> {
  const creds = loadDirectB2Credentials();
  if (!creds) throw new Error('Chưa cấu hình Backblaze B2.');

  const { session, bucketId } = await resolveDirectBucket(creds);
  const nextFileName = sanitizeB2FileName(updates.fileName || track.fileName);
  let nextFileId = track.b2FileId;

  if (nextFileName !== track.fileName && track.b2FileId) {
    const copyRes = await b2Request<B2FileEntry>(`${session.apiUrl}/b2api/v2/b2_copy_file`, {
      method: 'POST',
      headers: {
        Authorization: session.authorizationToken,
        'Content-Type': 'application/json',
      },
      body: {
        sourceFileId: track.b2FileId,
        destinationBucketId: bucketId,
        fileName: nextFileName,
        metadataDirective: 'REPLACE',
        contentType: getMimeType(nextFileName),
        fileInfo: {
          title: encodeURIComponent(updates.title.slice(0, 500)),
          artist: encodeURIComponent(updates.artist.slice(0, 500)),
          album: encodeURIComponent(updates.album.slice(0, 500)),
        },
      },
    });
    if (!copyRes.ok || !copyRes.data) {
      throw new Error(`Không thể đổi tên tệp trên Backblaze B2 (${copyRes.status}): ${copyRes.rawText}`);
    }
    const copied = copyRes.data;
    await deleteDirectB2FileAllVersions(creds, {
      fileId: track.b2FileId,
      fileName: track.fileName,
    });
    nextFileId = copied.fileId;
  }

  const now = new Date().toISOString();
  const current = loadCachedDirectB2Tracks();
  const nextTracks = current.map((t) =>
    t.id === track.id
      ? {
          ...t,
          title: updates.title.trim() || t.title,
          artist: updates.artist.trim() || t.artist,
          album: updates.album.trim() || t.album,
          fileName: nextFileName,
          b2FileId: nextFileId,
          format: getFormatFromFileName(nextFileName),
          coverUrl: updates.coverUrl.trim() || undefined,
          lyrics: updates.lyrics.trim() || undefined,
          updatedAt: now,
        }
      : t
  );

  saveCachedDirectB2Tracks(nextTracks);
  localStorage.setItem(DIRECT_B2_LAST_SYNC_KEY, now);
  await pushDirectCatalogManifest(creds, nextTracks).catch(() => {});

  return {
    tracks: nextTracks,
    b2Status: getDirectB2Status(),
    message: 'Đã cập nhật thông tin bài hát và đồng bộ lên Backblaze B2.',
  };
}

export async function directB2DeleteTrack(
  track: Track
): Promise<{ tracks: Track[]; b2Status: B2ConfigStatus; message: string }> {
  const creds = loadDirectB2Credentials();
  if (!creds) throw new Error('Chưa cấu hình Backblaze B2.');

  await deleteDirectB2FileAllVersions(creds, {
    fileId: track.b2FileId,
    fileName: track.fileName,
  });

  const now = new Date().toISOString();
  const nextTracks = loadCachedDirectB2Tracks().filter((t) => t.id !== track.id);
  saveCachedDirectB2Tracks(nextTracks);
  localStorage.setItem(DIRECT_B2_LAST_SYNC_KEY, now);
  await pushDirectCatalogManifest(creds, nextTracks).catch(() => {});

  return {
    tracks: nextTracks,
    b2Status: getDirectB2Status(),
    message: `Đã xóa "${track.title}" khỏi Backblaze B2.`,
  };
}

export async function directB2DetectCover(track: Track): Promise<{
  coverUrl: string;
  tracks: Track[];
  b2Status: B2ConfigStatus;
  message: string;
}> {
  const creds = loadDirectB2Credentials();
  if (!creds) throw new Error('Chưa cấu hình Backblaze B2.');

  const found = await lookupItunesCoverUrl(track.title, track.artist);
  if (!found) {
    throw new Error('Không tìm thấy ảnh bìa phù hợp trên thư viện trực tuyến.');
  }

  const now = new Date().toISOString();
  const nextTracks = loadCachedDirectB2Tracks().map((t) =>
    t.id === track.id ? { ...t, coverUrl: found, updatedAt: now } : t
  );
  saveCachedDirectB2Tracks(nextTracks);
  await pushDirectCatalogManifest(creds, nextTracks).catch(() => {});

  return {
    coverUrl: found,
    tracks: nextTracks,
    b2Status: getDirectB2Status(),
    message: 'Đã tự động nhận diện ảnh bìa cho bài hát.',
  };
}
