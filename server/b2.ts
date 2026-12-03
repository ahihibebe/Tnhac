import crypto from 'node:crypto';
import type { OnlineStorageStats, Track } from '../src/types/music.ts';
import { fixMojibakeText } from './metadata.ts';

export interface B2Credentials {
  keyId: string;
  applicationKey: string;
  bucketId: string;
  bucketName: string;
}

interface B2AuthSession {
  accountId: string;
  authorizationToken: string;
  apiUrl: string;
  downloadUrl: string;
  allowedBucketId?: string;
  allowedBucketName?: string;
  expiresAt: number;
  configHash: string;
}

export interface B2FileEntry {
  fileId: string;
  fileName: string;
  contentLength: number;
  contentType: string;
  contentSha1: string;
  uploadTimestamp: number;
  fileInfo?: Record<string, string>;
}

const AUDIO_EXTENSIONS = new Set(['mp3', 'flac', 'wav', 'ogg', 'm4a', 'aac', 'webm', 'opus']);
const CATALOG_MANIFEST_FILE = '._ttpod_catalog.json';

let cachedSession: B2AuthSession | null = null;
const inFlightAuth = new Map<string, Promise<B2AuthSession>>();

export class B2HttpError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'B2HttpError';
    this.status = status;
    this.code = code;
  }
}

function parseB2ErrorSummary(rawBody: string): { code: string; detail: string } {
  try {
    const parsed = JSON.parse(rawBody) as { code?: string; message?: string };
    return {
      code: typeof parsed.code === 'string' ? parsed.code : '',
      detail: typeof parsed.message === 'string' ? parsed.message : rawBody.replace(/\s+/g, ' ').trim(),
    };
  } catch {
    return {
      code: '',
      detail: rawBody.replace(/\s+/g, ' ').trim(),
    };
  }
}

function hashConfig(creds: B2Credentials): string {
  return crypto
    .createHash('sha256')
    .update(`${creds.keyId}:${creds.applicationKey}:${creds.bucketId}:${creds.bucketName}`)
    .digest('hex');
}

export function clearB2SessionCache(): void {
  cachedSession = null;
  inFlightAuth.clear();
}

export function isAudioFileName(fileName: string): boolean {
  const base = fileName.split('/').pop() || fileName;
  if (base.startsWith('._')) return false;
  const ext = base.split('.').pop()?.toLowerCase() || '';
  return AUDIO_EXTENSIONS.has(ext);
}

export function encodeB2Path(fileName: string): string {
  return fileName
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

export async function authorizeB2(creds: B2Credentials): Promise<B2AuthSession> {
  if (!creds.keyId || !creds.applicationKey) {
    throw new B2HttpError(400, 'missing_credentials', 'Thiếu Backblaze Key ID hoặc Application Key.');
  }

  const configHash = hashConfig(creds);
  if (cachedSession && cachedSession.configHash === configHash && Date.now() < cachedSession.expiresAt) {
    return cachedSession;
  }

  const existingPromise = inFlightAuth.get(configHash);
  if (existingPromise) {
    return existingPromise;
  }

  const authPromise = (async (): Promise<B2AuthSession> => {
    const basicAuth = Buffer.from(`${creds.keyId}:${creds.applicationKey}`, 'utf8').toString('base64');
    const res = await fetch('https://api.backblazeb2.com/b2api/v2/b2_authorize_account', {
      method: 'GET',
      headers: {
        Authorization: `Basic ${basicAuth}`,
      },
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      const { code, detail } = parseB2ErrorSummary(errText);
      const hint =
        res.status === 401
          ? 'Key ID hoặc Application Key Backblaze B2 không hợp lệ hoặc đã bị thu hồi.'
          : detail || `Mã lỗi HTTP ${res.status}`;
      throw new B2HttpError(
        res.status,
        code || (res.status === 401 ? 'unauthorized' : 'b2_auth_failed'),
        `Xác thực Backblaze B2 thất bại (${res.status}): ${hint}`
      );
    }

    const data = (await res.json()) as {
      accountId: string;
      authorizationToken: string;
      apiUrl: string;
      downloadUrl: string;
      allowed?: {
        bucketId?: string;
        bucketName?: string;
      };
    };

    cachedSession = {
      accountId: data.accountId,
      authorizationToken: data.authorizationToken,
      apiUrl: data.apiUrl,
      downloadUrl: data.downloadUrl,
      allowedBucketId: data.allowed?.bucketId,
      allowedBucketName: data.allowed?.bucketName,
      expiresAt: Date.now() + 10 * 60 * 60 * 1000, // 10 hours
      configHash,
    };

    return cachedSession;
  })();

  inFlightAuth.set(configHash, authPromise);
  try {
    return await authPromise;
  } finally {
    inFlightAuth.delete(configHash);
  }
}

export async function resolveBucketInfo(
  creds: B2Credentials
): Promise<{ session: B2AuthSession; bucketId: string; bucketName: string }> {
  let session = await authorizeB2(creds);

  let bucketId = creds.bucketId || session.allowedBucketId || '';
  let bucketName = creds.bucketName || session.allowedBucketName || '';

  if (bucketId && bucketName) {
    return { session, bucketId, bucketName };
  }

  let res = await fetch(`${session.apiUrl}/b2api/v2/b2_list_buckets`, {
    method: 'POST',
    headers: {
      Authorization: session.authorizationToken,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      accountId: session.accountId,
      ...(bucketId ? { bucketId } : {}),
      ...(bucketName ? { bucketName } : {}),
    }),
  });

  if (res.status === 401) {
    clearB2SessionCache();
    session = await authorizeB2(creds);
    res = await fetch(`${session.apiUrl}/b2api/v2/b2_list_buckets`, {
      method: 'POST',
      headers: {
        Authorization: session.authorizationToken,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        accountId: session.accountId,
        ...(bucketId ? { bucketId } : {}),
        ...(bucketName ? { bucketName } : {}),
      }),
    });
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    if (bucketId) {
      return { session, bucketId, bucketName: bucketName || 'b2-bucket' };
    }
    const { code, detail } = parseB2ErrorSummary(errText);
    throw new B2HttpError(
      res.status,
      code || 'b2_bucket_error',
      `Không thể truy vấn Bucket Backblaze B2 (${res.status}): ${detail || 'Lỗi truy vấn bucket'}`
    );
  }

  const data = (await res.json()) as {
    buckets: Array<{ bucketId: string; bucketName: string }>;
  };

  const matched =
    data.buckets.find((b) => (bucketId && b.bucketId === bucketId) || (bucketName && b.bucketName === bucketName)) ||
    data.buckets[0];

  if (!matched) {
    throw new B2HttpError(404, 'bucket_not_found', 'Không tìm thấy Bucket nào trên tài khoản Backblaze B2.');
  }

  return {
    session,
    bucketId: matched.bucketId,
    bucketName: matched.bucketName,
  };
}

export async function uploadFileToB2(
  creds: B2Credentials,
  params: {
    fileName: string;
    buffer: Buffer;
    contentType: string;
    fileInfo?: Record<string, string>;
  }
): Promise<B2FileEntry> {
  const { session, bucketId } = await resolveBucketInfo(creds);

  const getUrlRes = await fetch(`${session.apiUrl}/b2api/v2/b2_get_upload_url`, {
    method: 'POST',
    headers: {
      Authorization: session.authorizationToken,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ bucketId }),
  });

  if (!getUrlRes.ok) {
    const errText = await getUrlRes.text();
    throw new Error(`Không lấy được URL tải lên B2 (${getUrlRes.status}): ${errText}`);
  }

  const { uploadUrl, authorizationToken } = (await getUrlRes.json()) as {
    uploadUrl: string;
    authorizationToken: string;
  };

  const sha1 = crypto.createHash('sha1').update(params.buffer).digest('hex');
  const headers: Record<string, string> = {
    Authorization: authorizationToken,
    'X-Bz-File-Name': encodeB2Path(params.fileName),
    'Content-Type': params.contentType || 'b2/x-auto',
    'Content-Length': String(params.buffer.byteLength),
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
    body: new Uint8Array(params.buffer),
  });

  if (!uploadRes.ok) {
    const errText = await uploadRes.text();
    throw new Error(`Tải tệp lên Backblaze B2 thất bại (${uploadRes.status}): ${errText}`);
  }

  return (await uploadRes.json()) as B2FileEntry;
}

export async function listB2Files(creds: B2Credentials): Promise<{
  bucketId: string;
  bucketName: string;
  files: B2FileEntry[];
}> {
  const { session, bucketId, bucketName } = await resolveBucketInfo(creds);
  const allFiles: B2FileEntry[] = [];
  let nextFileName: string | null = null;

  for (let page = 0; page < 5; page += 1) {
    const res = await fetch(`${session.apiUrl}/b2api/v2/b2_list_file_names`, {
      method: 'POST',
      headers: {
        Authorization: session.authorizationToken,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        bucketId,
        maxFileCount: 500,
        ...(nextFileName ? { startFileName: nextFileName } : {}),
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Không thể đọc danh sách tệp từ Backblaze B2 (${res.status}): ${errText}`);
    }

    const data = (await res.json()) as {
      files: Array<{
        fileId: string;
        fileName: string;
        contentLength: number;
        contentType: string;
        contentSha1: string;
        uploadTimestamp: number;
        fileInfo?: Record<string, string>;
        action: string;
      }>;
      nextFileName: string | null;
    };

    for (const f of data.files) {
      if (f.action === 'upload') {
        allFiles.push(f);
      }
    }

    if (!data.nextFileName) break;
    nextFileName = data.nextFileName;
  }

  return { bucketId, bucketName, files: allFiles };
}

export async function deleteB2FileAllVersions(
  creds: B2Credentials,
  params: { fileId?: string; fileName: string }
): Promise<void> {
  const { session, bucketId } = await resolveBucketInfo(creds);

  const versionsRes = await fetch(`${session.apiUrl}/b2api/v2/b2_list_file_versions`, {
    method: 'POST',
    headers: {
      Authorization: session.authorizationToken,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      bucketId,
      startFileName: params.fileName,
      prefix: params.fileName,
      maxFileCount: 100,
    }),
  });

  const deletedIds = new Set<string>();

  if (versionsRes.ok) {
    const data = (await versionsRes.json()) as {
      files: Array<{ fileId: string; fileName: string }>;
    };

    for (const entry of data.files) {
      if (entry.fileName === params.fileName) {
        const delRes = await fetch(`${session.apiUrl}/b2api/v2/b2_delete_file_version`, {
          method: 'POST',
          headers: {
            Authorization: session.authorizationToken,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            fileId: entry.fileId,
            fileName: entry.fileName,
          }),
        });
        if (delRes.ok) {
          deletedIds.add(entry.fileId);
        }
      }
    }
  }

  if (params.fileId && !deletedIds.has(params.fileId)) {
    const delRes = await fetch(`${session.apiUrl}/b2api/v2/b2_delete_file_version`, {
      method: 'POST',
      headers: {
        Authorization: session.authorizationToken,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        fileId: params.fileId,
        fileName: params.fileName,
      }),
    });

    if (!delRes.ok) {
      const errText = await delRes.text();
      throw new Error(`Không thể xóa tệp trên Backblaze B2 (${delRes.status}): ${errText}`);
    }
  }
}

export async function renameB2File(
  creds: B2Credentials,
  params: {
    sourceFileId: string;
    oldFileName: string;
    newFileName: string;
    fileInfo?: Record<string, string>;
  }
): Promise<B2FileEntry> {
  const { session, bucketId } = await resolveBucketInfo(creds);

  const copyRes = await fetch(`${session.apiUrl}/b2api/v2/b2_copy_file`, {
    method: 'POST',
    headers: {
      Authorization: session.authorizationToken,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      sourceFileId: params.sourceFileId,
      destinationBucketId: bucketId,
      fileName: params.newFileName,
      metadataDirective: params.fileInfo ? 'REPLACE' : 'COPY',
      ...(params.fileInfo ? { fileInfo: params.fileInfo } : {}),
    }),
  });

  if (!copyRes.ok) {
    const errText = await copyRes.text();
    throw new Error(`Không thể đổi tên tệp trên Backblaze B2 (${copyRes.status}): ${errText}`);
  }

  const copied = (await copyRes.json()) as B2FileEntry;

  if (params.oldFileName !== params.newFileName) {
    await deleteB2FileAllVersions(creds, {
      fileId: params.sourceFileId,
      fileName: params.oldFileName,
    });
  }

  return copied;
}

export function formatB2DownloadError(status: number, bodyText = ''): { code: string; message: string } {
  const lower = bodyText.toLowerCase();
  if (status === 403 && (lower.includes('download_cap_exceeded') || lower.includes('cap_exceeded') || lower.includes('bandwidth'))) {
    return {
      code: 'download_cap_exceeded',
      message: 'Tài khoản Backblaze B2 đã chạm giới hạn băng thông tải xuống trong ngày (Daily Download Cap).',
    };
  }
  if (status === 401 || lower.includes('bad_auth_token') || lower.includes('expired_auth_token')) {
    return {
      code: 'unauthorized',
      message: 'Phiên xác thực Backblaze B2 đã hết hạn hoặc khóa không hợp lệ.',
    };
  }
  if (status === 404 || lower.includes('not_found')) {
    return {
      code: 'not_found',
      message: 'Tệp âm thanh không còn tồn tại trên Bucket Backblaze B2.',
    };
  }
  return {
    code: `b2_http_${status}`,
    message: `Không thể tải luồng âm thanh từ Backblaze B2 (mã ${status}).`,
  };
}

export async function downloadB2FileStream(
  creds: B2Credentials,
  params: { fileId?: string; fileName: string; rangeHeader?: string }
): Promise<globalThis.Response> {
  const runRequest = async () => {
    const { session, bucketName } = await resolveBucketInfo(creds);
    const url = params.fileId
      ? `${session.downloadUrl}/b2api/v2/b2_download_file_by_id?fileId=${encodeURIComponent(params.fileId)}`
      : `${session.downloadUrl}/file/${encodeURIComponent(bucketName)}/${encodeB2Path(params.fileName)}`;

    const headers: Record<string, string> = {
      Authorization: session.authorizationToken,
    };
    if (params.rangeHeader) {
      headers.Range = params.rangeHeader;
    }

    return fetch(url, { method: 'GET', headers });
  };

  let res = await runRequest();
  if (res.status === 401) {
    clearB2SessionCache();
    res = await runRequest();
  }
  return res;
}

export function getB2StorageStats(tracks: Track[], bucketName?: string): OnlineStorageStats {
  const b2Tracks = tracks.filter((t) => t.source === 'b2');
  const usedBytes = b2Tracks.reduce((sum, t) => sum + (Number(t.fileSize) || 0), 0);
  const quotaGb = Number(process.env.B2_QUOTA_GB || 10);
  const quotaBytes = Math.max(1, quotaGb) * 1024 * 1024 * 1024;
  return {
    usedBytes,
    quotaBytes,
    remainingBytes: Math.max(0, quotaBytes - usedBytes),
    trackCount: b2Tracks.length,
    bucketName,
  };
}

export async function pushCatalogManifestToB2(creds: B2Credentials, tracks: Track[]): Promise<void> {
  const b2Tracks = tracks.filter((t) => t.source === 'b2');
  const payload = Buffer.from(
    JSON.stringify({ updatedAt: new Date().toISOString(), tracks: b2Tracks }, null, 2),
    'utf8'
  );
  await uploadFileToB2(creds, {
    fileName: CATALOG_MANIFEST_FILE,
    buffer: payload,
    contentType: 'application/json',
  });
}

export async function fetchCatalogManifestFromB2(creds: B2Credentials): Promise<Track[] | null> {
  try {
    const res = await downloadB2FileStream(creds, { fileName: CATALOG_MANIFEST_FILE });
    if (!res.ok) return null;
    const json = (await res.json()) as { tracks?: Track[] };
    if (!Array.isArray(json.tracks)) return null;
    return json.tracks.map((t) => ({
      ...t,
      title: fixMojibakeText(t.title) || t.title,
      artist: fixMojibakeText(t.artist) || t.artist,
      album: fixMojibakeText(t.album) || t.album,
    }));
  } catch {
    return null;
  }
}

export function parseTrackTitleAndArtist(fileName: string): { title: string; artist: string } {
  const baseName = fixMojibakeText((fileName.split('/').pop() || fileName).replace(/\.[^.]+$/, ''));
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
