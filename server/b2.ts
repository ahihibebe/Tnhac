import crypto from 'node:crypto';
import type { Track } from '../src/types/music.ts';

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
let b2DownloadCapExceededUntil = 0;

function hashConfig(creds: B2Credentials): string {
  return crypto
    .createHash('sha256')
    .update(`${creds.keyId}:${creds.applicationKey}:${creds.bucketId}:${creds.bucketName}`)
    .digest('hex');
}

export function clearB2SessionCache(): void {
  cachedSession = null;
  b2DownloadCapExceededUntil = 0;
}

export function isB2DownloadCapCooldownActive(): boolean {
  return Date.now() < b2DownloadCapExceededUntil;
}

export function markB2DownloadCapExceeded(durationMs = 10 * 60 * 1000): void {
  b2DownloadCapExceededUntil = Date.now() + durationMs;
}

export function clearB2DownloadCapCooldown(): void {
  b2DownloadCapExceededUntil = 0;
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
    throw new Error('Thiếu Backblaze Key ID hoặc Application Key.');
  }

  const configHash = hashConfig(creds);
  if (cachedSession && cachedSession.configHash === configHash && Date.now() < cachedSession.expiresAt) {
    return cachedSession;
  }

  const basicAuth = Buffer.from(`${creds.keyId}:${creds.applicationKey}`, 'utf8').toString('base64');
  const res = await fetch('https://api.backblazeb2.com/b2api/v2/b2_authorize_account', {
    method: 'GET',
    headers: {
      Authorization: `Basic ${basicAuth}`,
    },
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Xác thực Backblaze B2 thất bại (${res.status}): ${errText}`);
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
}

export async function resolveBucketInfo(
  creds: B2Credentials
): Promise<{ session: B2AuthSession; bucketId: string; bucketName: string }> {
  const session = await authorizeB2(creds);

  let bucketId = creds.bucketId || session.allowedBucketId || '';
  let bucketName = creds.bucketName || session.allowedBucketName || '';

  if (bucketId && bucketName) {
    return { session, bucketId, bucketName };
  }

  const res = await fetch(`${session.apiUrl}/b2api/v2/b2_list_buckets`, {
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

  if (!res.ok) {
    const errText = await res.text();
    if (bucketId) {
      return { session, bucketId, bucketName: bucketName || 'b2-bucket' };
    }
    throw new Error(`Không thể truy vấn Bucket Backblaze B2 (${res.status}): ${errText}`);
  }

  const data = (await res.json()) as {
    buckets: Array<{ bucketId: string; bucketName: string }>;
  };

  const matched =
    data.buckets.find((b) => (bucketId && b.bucketId === bucketId) || (bucketName && b.bucketName === bucketName)) ||
    data.buckets[0];

  if (!matched) {
    throw new Error('Không tìm thấy Bucket nào trên tài khoản Backblaze B2.');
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

export async function renameB2File(
  creds: B2Credentials,
  params: {
    sourceFileId: string;
    oldFileName: string;
    newFileName: string;
    contentType?: string;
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
      ...(params.fileInfo
        ? {
            contentType: params.contentType || 'b2/x-auto',
            fileInfo: params.fileInfo,
          }
        : {}),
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

export interface B2ParsedError {
  code: string;
  message: string;
  rawText: string;
}

export async function parseB2ErrorBody(res: globalThis.Response): Promise<B2ParsedError> {
  try {
    const rawText = await res.text();
    if (!rawText) {
      return { code: '', message: '', rawText: '' };
    }
    try {
      const json = JSON.parse(rawText) as { code?: unknown; message?: unknown };
      return {
        code: typeof json.code === 'string' ? json.code : '',
        message: typeof json.message === 'string' ? json.message : '',
        rawText,
      };
    } catch {
      return { code: '', message: '', rawText };
    }
  } catch {
    return { code: '', message: '', rawText: '' };
  }
}

export function formatB2DownloadError(
  status: number,
  parsed: B2ParsedError
): { httpStatus: number; code: string; error: string } {
  if (parsed.code === 'download_cap_exceeded') {
    markB2DownloadCapExceeded();
    return {
      httpStatus: 403,
      code: 'download_cap_exceeded',
      error:
        'Backblaze B2 đã hết hạn mức tải xuống hôm nay (gói miễn phí giới hạn 1 GB băng thông hoặc 2.500 lượt tải Class B/ngày). Hãy vào Backblaze.com → Caps & Alerts để tăng hạn mức hoặc chờ qua ngày mới.',
    };
  }
  if (
    status === 401 ||
    parsed.code === 'expired_auth_token' ||
    parsed.code === 'bad_auth_token' ||
    parsed.code === 'unauthorized'
  ) {
    return {
      httpStatus: 401,
      code: parsed.code || 'unauthorized',
      error:
        'Phiên xác thực Backblaze B2 không hợp lệ hoặc Application Key thiếu quyền đọc tệp (readFiles). Hãy kiểm tra lại cấu hình trong Quản trị.',
    };
  }
  if (status === 404 || parsed.code === 'not_found' || parsed.code === 'file_not_present') {
    return {
      httpStatus: 404,
      code: parsed.code || 'not_found',
      error:
        'Không tìm thấy tệp âm thanh trên Backblaze B2 (có thể tệp đã bị đổi tên hoặc xóa). Hãy bấm Cập nhật danh sách trong Quản trị.',
    };
  }
  if (status === 403) {
    return {
      httpStatus: 403,
      code: parsed.code || 'forbidden',
      error: parsed.message
        ? `Backblaze B2 từ chối tải tệp (${parsed.code || '403'}): ${parsed.message}`
        : 'Backblaze B2 từ chối quyền tải tệp (403). Hãy kiểm tra quyền Application Key và hạn mức tài khoản.',
    };
  }
  return {
    httpStatus: status >= 400 ? status : 502,
    code: parsed.code || 'b2_error',
    error: parsed.message
      ? `Không thể tải luồng âm thanh từ Backblaze B2 (${status}${parsed.code ? ` - ${parsed.code}` : ''}): ${parsed.message}`
      : `Không thể tải luồng âm thanh từ Backblaze B2 (HTTP ${status}).`,
  };
}

export async function downloadB2FileStream(
  creds: B2Credentials,
  params: { fileId?: string; fileName: string; rangeHeader?: string }
): Promise<globalThis.Response> {
  const performFetch = async (useFileNameFallback = false) => {
    const { session, bucketName } = await resolveBucketInfo(creds);
    const useById = Boolean(params.fileId) && !useFileNameFallback;
    const url = useById
      ? `${session.downloadUrl}/b2api/v2/b2_download_file_by_id?fileId=${encodeURIComponent(
          params.fileId as string
        )}`
      : `${session.downloadUrl}/file/${encodeURIComponent(bucketName)}/${encodeB2Path(
          params.fileName
        )}`;

    const headers: Record<string, string> = {
      Authorization: session.authorizationToken,
    };
    if (params.rangeHeader) {
      headers.Range = params.rangeHeader;
    }

    return fetch(url, { method: 'GET', headers });
  };

  let res = await performFetch(false);

  // Retry once on 401 (stale/expired cached auth token)
  if (res.status === 401) {
    await res.body?.cancel().catch(() => {});
    clearB2SessionCache();
    res = await performFetch(false);
  }

  // Retry once by fileName if fileId returned 404 (e.g. re-uploaded file with newer fileId)
  if (res.status === 404 && params.fileId && params.fileName) {
    await res.body?.cancel().catch(() => {});
    res = await performFetch(true);
  }

  if (res.ok || res.status === 206) {
    clearB2DownloadCapCooldown();
  }

  return res;
}

export async function testB2DownloadCapability(
  creds: B2Credentials,
  sampleTrack?: { fileId?: string; fileName: string }
): Promise<{ ok: boolean; code?: string; error?: string }> {
  if (!sampleTrack?.fileName) {
    return { ok: true };
  }
  try {
    const res = await downloadB2FileStream(creds, {
      fileId: sampleTrack.fileId,
      fileName: sampleTrack.fileName,
      rangeHeader: 'bytes=0-0',
    });
    if (res.ok || res.status === 206) {
      await res.body?.cancel().catch(() => {});
      return { ok: true };
    }
    const parsed = await parseB2ErrorBody(res);
    const formatted = formatB2DownloadError(res.status, parsed);
    return { ok: false, code: formatted.code, error: formatted.error };
  } catch (err) {
    return {
      ok: false,
      code: 'network_error',
      error: err instanceof Error ? err.message : 'Không thể kiểm tra luồng tải từ Backblaze B2.',
    };
  }
}

export async function pruneB2FileOldVersions(
  creds: B2Credentials,
  fileName: string,
  keepFileId?: string
): Promise<void> {
  const { session, bucketId } = await resolveBucketInfo(creds);
  let startFileName: string | null = fileName;
  let startFileId: string | null = null;
  let keptNewestUpload = Boolean(keepFileId);

  for (let page = 0; page < 20; page += 1) {
    const versionsRes = await fetch(`${session.apiUrl}/b2api/v2/b2_list_file_versions`, {
      method: 'POST',
      headers: {
        Authorization: session.authorizationToken,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        bucketId,
        startFileName,
        ...(startFileId ? { startFileId } : {}),
        prefix: fileName,
        maxFileCount: 100,
      }),
    });

    if (!versionsRes.ok) break;
    const data = (await versionsRes.json()) as {
      files?: Array<{ fileId: string; fileName: string; action?: string }>;
      nextFileName?: string | null;
      nextFileId?: string | null;
    };

    for (const entry of data.files || []) {
      if (entry.fileName !== fileName) continue;
      if (keepFileId && entry.fileId === keepFileId) continue;
      if (!keepFileId && !keptNewestUpload && (!entry.action || entry.action === 'upload')) {
        keptNewestUpload = true;
        continue;
      }
      await fetch(`${session.apiUrl}/b2api/v2/b2_delete_file_version`, {
        method: 'POST',
        headers: {
          Authorization: session.authorizationToken,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          fileId: entry.fileId,
          fileName: entry.fileName,
        }),
      }).catch(() => {});
    }

    if (!data.nextFileName || data.nextFileName !== fileName) break;
    startFileName = data.nextFileName;
    startFileId = data.nextFileId || null;
  }
}

export async function pushCatalogManifestToB2(creds: B2Credentials, tracks: Track[]): Promise<void> {
  const b2Tracks = tracks.filter((t) => t.source === 'b2');
  const payload = Buffer.from(
    JSON.stringify({ updatedAt: new Date().toISOString(), tracks: b2Tracks }, null, 2),
    'utf8'
  );
  const uploaded = await uploadFileToB2(creds, {
    fileName: CATALOG_MANIFEST_FILE,
    buffer: payload,
    contentType: 'application/json',
  });
  await pruneB2FileOldVersions(creds, CATALOG_MANIFEST_FILE, uploaded.fileId).catch(() => {});
}

export async function fetchCatalogManifestFromB2(creds: B2Credentials): Promise<Track[] | null> {
  try {
    const res = await downloadB2FileStream(creds, { fileName: CATALOG_MANIFEST_FILE });
    if (!res.ok) return null;
    const json = (await res.json()) as { tracks?: Track[] };
    return Array.isArray(json.tracks) ? json.tracks : null;
  } catch {
    return null;
  }
}

export function parseTrackTitleAndArtist(fileName: string): { title: string; artist: string } {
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
