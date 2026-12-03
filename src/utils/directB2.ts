import type { B2ConfigStatus, Track } from '../types/music';

export interface DirectB2Credentials {
  keyId: string;
  applicationKey: string;
  bucketId: string;
  bucketName: string;
}

interface DirectB2Session {
  accountId: string;
  authorizationToken: string;
  apiUrl: string;
  downloadUrl: string;
  bucketId: string;
  bucketName: string;
  expiresAt: number;
}

const DIRECT_B2_STORAGE_KEY = 'tnhac_direct_b2_config_v1';
const DIRECT_B2_CACHE_TRACKS_KEY = 'tnhac_direct_b2_tracks_v1';
const AUDIO_EXTS = new Set(['mp3', 'flac', 'wav', 'ogg', 'm4a', 'aac', 'webm', 'opus']);
const CATALOG_MANIFEST_FILE = '._ttpod_catalog.json';

let directSession: DirectB2Session | null = null;

export function fixMojibakeText(input?: string): string {
  if (!input) return '';
  let text = input.replace(/\0/g, '').trim();
  // Detect UTF-8 bytes accidentally decoded as Latin-1 / Windows-1252 (common Vietnamese mojibake)
  if (/[\u00C2\u00C3\u00E1\u00E2\u00C4\u00C5]/.test(text)) {
    try {
      const bytes = new Uint8Array(text.length);
      let allSingleByte = true;
      for (let i = 0; i < text.length; i += 1) {
        const code = text.charCodeAt(i);
        if (code > 0xff) {
          allSingleByte = false;
          break;
        }
        bytes[i] = code;
      }
      if (allSingleByte) {
        const decoded = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
        if (decoded && decoded !== text) {
          text = decoded.trim();
        }
      }
    } catch {
      // Keep original text if not valid UTF-8 byte sequence
    }
  }
  return text;
}

export function loadDirectB2Credentials(): DirectB2Credentials | null {
  try {
    const raw = localStorage.getItem(DIRECT_B2_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DirectB2Credentials>;
    if (!parsed.keyId || !parsed.applicationKey) return null;
    return {
      keyId: parsed.keyId,
      applicationKey: parsed.applicationKey,
      bucketId: parsed.bucketId || '',
      bucketName: parsed.bucketName || '',
    };
  } catch {
    return null;
  }
}

export function saveDirectB2Credentials(creds: DirectB2Credentials | null): void {
  directSession = null;
  try {
    if (!creds) {
      localStorage.removeItem(DIRECT_B2_STORAGE_KEY);
    } else {
      localStorage.setItem(DIRECT_B2_STORAGE_KEY, JSON.stringify(creds));
    }
  } catch {
    // Ignore storage errors
  }
}

export function loadCachedDirectB2Tracks(): Track[] {
  try {
    const raw = localStorage.getItem(DIRECT_B2_CACHE_TRACKS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as Track[]) : [];
  } catch {
    return [];
  }
}

export function saveCachedDirectB2Tracks(tracks: Track[]): void {
  try {
    localStorage.setItem(DIRECT_B2_CACHE_TRACKS_KEY, JSON.stringify(tracks));
  } catch {
    // Ignore storage errors
  }
}

export function getDirectB2Status(creds: DirectB2Credentials | null, tracks: Track[] = []): B2ConfigStatus {
  if (!creds) {
    return {
      configured: false,
      keyIdMasked: '',
      bucketName: '',
      bucketId: '',
      source: 'none',
    };
  }
  const b2Tracks = tracks.filter((t) => t.source === 'b2');
  const usedBytes = b2Tracks.reduce((acc, t) => acc + (Number(t.fileSize) || 0), 0);
  const quotaBytes = 10 * 1024 * 1024 * 1024;
  return {
    configured: true,
    hasApplicationKey: Boolean(creds.applicationKey),
    appKeyMasked:
      creds.applicationKey.length > 8
        ? `${creds.applicationKey.slice(0, 4)}••••${creds.applicationKey.slice(-4)}`
        : '••••••••',
    keyIdMasked:
      creds.keyId.length > 8 ? `${creds.keyId.slice(0, 4)}••••${creds.keyId.slice(-4)}` : '••••••••',
    bucketName: creds.bucketName || 'B2 Bucket',
    bucketId: creds.bucketId,
    source: 'saved',
    lastSyncedAt: new Date().toISOString(),
    storage: {
      usedBytes,
      quotaBytes,
      remainingBytes: Math.max(0, quotaBytes - usedBytes),
      trackCount: b2Tracks.length,
      bucketName: creds.bucketName,
    },
  };
}

async function authorizeDirectB2(creds: DirectB2Credentials): Promise<DirectB2Session> {
  if (directSession && Date.now() < directSession.expiresAt) {
    return directSession;
  }

  const basic = btoa(`${creds.keyId}:${creds.applicationKey}`);
  const authRes = await fetch('https://api.backblazeb2.com/b2api/v2/b2_authorize_account', {
    method: 'GET',
    headers: { Authorization: `Basic ${basic}` },
  });
  if (!authRes.ok) {
    const errText = await authRes.text().catch(() => '');
    let hint = '';
    try {
      const parsed = JSON.parse(errText) as { message?: string };
      hint = parsed.message || '';
    } catch {
      hint = errText.replace(/\s+/g, ' ').trim();
    }
    throw new Error(
      `Xác thực Backblaze B2 thất bại (${authRes.status}): ${
        hint || 'Key ID hoặc Application Key không hợp lệ.'
      }`
    );
  }
  const data = (await authRes.json()) as {
    accountId: string;
    authorizationToken: string;
    apiUrl: string;
    downloadUrl: string;
    allowed?: { bucketId?: string; bucketName?: string };
  };

  let bucketId = creds.bucketId || data.allowed?.bucketId || '';
  let bucketName = creds.bucketName || data.allowed?.bucketName || '';

  if (!bucketId || !bucketName) {
    const bucketsRes = await fetch(`${data.apiUrl}/b2api/v2/b2_list_buckets`, {
      method: 'POST',
      headers: {
        Authorization: data.authorizationToken,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        accountId: data.accountId,
        ...(bucketId ? { bucketId } : {}),
        ...(bucketName ? { bucketName } : {}),
      }),
    });
    if (bucketsRes.ok) {
      const bData = (await bucketsRes.json()) as {
        buckets: Array<{ bucketId: string; bucketName: string }>;
      };
      const matched =
        bData.buckets.find((b) => (bucketId && b.bucketId === bucketId) || (bucketName && b.bucketName === bucketName)) ||
        bData.buckets[0];
      if (matched) {
        bucketId = matched.bucketId;
        bucketName = matched.bucketName;
      }
    }
  }

  if (!bucketId) {
    throw new Error('Không tìm thấy Bucket ID trên tài khoản Backblaze B2.');
  }

  directSession = {
    accountId: data.accountId,
    authorizationToken: data.authorizationToken,
    apiUrl: data.apiUrl,
    downloadUrl: data.downloadUrl,
    bucketId,
    bucketName: bucketName || 'b2-bucket',
    expiresAt: Date.now() + 8 * 60 * 60 * 1000,
  };
  return directSession;
}

function parseFileTitleArtist(fileName: string): { title: string; artist: string } {
  const base = fixMojibakeText((fileName.split('/').pop() || fileName).replace(/\.[^.]+$/, ''));
  const parts = base.split(' - ');
  if (parts.length >= 2) {
    return {
      artist: parts[0].trim() || 'Nghệ sĩ chưa rõ',
      title: parts.slice(1).join(' - ').trim() || base,
    };
  }
  return {
    title: base.trim() || 'Bài hát B2',
    artist: 'Nghệ sĩ cá nhân',
  };
}

export async function directB2SyncTracks(creds: DirectB2Credentials): Promise<{
  tracks: Track[];
  b2Status: B2ConfigStatus;
}> {
  const session = await authorizeDirectB2(creds);
  const res = await fetch(`${session.apiUrl}/b2api/v2/b2_list_file_names`, {
    method: 'POST',
    headers: {
      Authorization: session.authorizationToken,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      bucketId: session.bucketId,
      maxFileCount: 500,
    }),
  });
  if (!res.ok) {
    throw new Error(`Không thể đọc danh sách tệp B2 (${res.status}).`);
  }
  const data = (await res.json()) as {
    files: Array<{
      fileId: string;
      fileName: string;
      contentLength: number;
      uploadTimestamp: number;
      fileInfo?: Record<string, string>;
      action: string;
    }>;
  };

  let manifestMap = new Map<string, Track>();
  try {
    const manifestUrl = `${session.downloadUrl}/file/${encodeURIComponent(session.bucketName)}/${encodeURIComponent(CATALOG_MANIFEST_FILE)}`;
    const mRes = await fetch(manifestUrl, {
      headers: { Authorization: session.authorizationToken },
    });
    if (mRes.ok) {
      const mJson = (await mRes.json()) as { tracks?: Track[] };
      if (Array.isArray(mJson.tracks)) {
        manifestMap = new Map(mJson.tracks.map((t) => [t.fileName, t]));
      }
    }
  } catch {
    // Optional manifest
  }

  const tracks: Track[] = [];
  for (const f of data.files) {
    if (f.action !== 'upload') continue;
    const base = f.fileName.split('/').pop() || f.fileName;
    if (base.startsWith('._')) continue;
    const ext = base.split('.').pop()?.toLowerCase() || '';
    if (!AUDIO_EXTS.has(ext)) continue;

    const existing = manifestMap.get(f.fileName);
    const parsed = parseFileTitleArtist(f.fileName);
    const title = fixMojibakeText(existing?.title || (f.fileInfo?.title ? decodeURIComponent(f.fileInfo.title) : '') || parsed.title);
    const artist = fixMojibakeText(existing?.artist || (f.fileInfo?.artist ? decodeURIComponent(f.fileInfo.artist) : '') || parsed.artist);
    const album = fixMojibakeText(existing?.album || (f.fileInfo?.album ? decodeURIComponent(f.fileInfo.album) : '') || 'Backblaze B2');

    tracks.push({
      id: existing?.id || `b2-${f.fileId.slice(-10)}`,
      title,
      artist,
      album,
      duration: existing?.duration || 0,
      format: ext.toUpperCase().slice(0, 6),
      fileName: f.fileName,
      fileSize: f.contentLength,
      source: 'b2',
      b2FileId: f.fileId,
      b2BucketId: session.bucketId,
      b2BucketName: session.bucketName,
      lyrics: existing?.lyrics,
      createdAt: new Date(f.uploadTimestamp || Date.now()).toISOString(),
      updatedAt: new Date().toISOString(),
    });
  }

  saveCachedDirectB2Tracks(tracks);
  const updatedCreds: DirectB2Credentials = {
    ...creds,
    bucketId: session.bucketId,
    bucketName: session.bucketName,
  };
  saveDirectB2Credentials(updatedCreds);

  return {
    tracks,
    b2Status: getDirectB2Status(updatedCreds, tracks),
  };
}

export async function directB2GetAuthorizedStream(
  creds: DirectB2Credentials,
  track: Track
): Promise<{ url: string; authorizationToken: string }> {
  const session = await authorizeDirectB2(creds);
  const url = track.b2FileId
    ? `${session.downloadUrl}/b2api/v2/b2_download_file_by_id?fileId=${encodeURIComponent(track.b2FileId)}`
    : `${session.downloadUrl}/file/${encodeURIComponent(session.bucketName)}/${track.fileName.split('/').map(encodeURIComponent).join('/')}`;

  return {
    url,
    authorizationToken: session.authorizationToken,
  };
}

export async function directB2FetchAudioBlobUrl(
  creds: DirectB2Credentials,
  track: Track
): Promise<string> {
  let { url, authorizationToken } = await directB2GetAuthorizedStream(creds, track);
  let res = await fetch(url, {
    headers: { Authorization: authorizationToken },
  });
  if (res.status === 401) {
    directSession = null;
    ({ url, authorizationToken } = await directB2GetAuthorizedStream(creds, track));
    res = await fetch(url, {
      headers: { Authorization: authorizationToken },
    });
  }
  if (!res.ok) {
    throw new Error(`Tải trực tiếp từ Backblaze B2 thất bại (${res.status}).`);
  }
  const rawBlob = await res.blob();
  const ext = track.fileName.split('.').pop()?.toLowerCase() || '';
  const mime =
    ext === 'mp3'
      ? 'audio/mpeg'
      : ext === 'flac'
        ? 'audio/flac'
        : ext === 'wav'
          ? 'audio/wav'
          : ext === 'm4a' || ext === 'mp4'
            ? 'audio/mp4'
            : ext === 'ogg' || ext === 'opus'
              ? 'audio/ogg'
              : ext === 'aac'
                ? 'audio/aac'
                : rawBlob.type || 'audio/mpeg';
  return URL.createObjectURL(new Blob([rawBlob], { type: mime }));
}
