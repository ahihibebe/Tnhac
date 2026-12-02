import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import { createServer as createViteServer } from 'vite';
import type { Track } from './src/types/music.ts';
import {
  readB2ConfigFromAdminTxt,
  requireAdmin,
  signAdminToken,
  updateAdminPasswordInTxt,
  updateB2ConfigInAdminTxt,
  verifyAdminCredentials,
  verifyAdminToken,
  type AuthenticatedRequest,
} from './server/auth.ts';
import {
  clearB2SessionCache,
  deleteB2FileAllVersions,
  downloadB2FileStream,
  fetchCatalogManifestFromB2,
  formatB2DownloadError,
  isAudioFileName,
  isB2DownloadCapCooldownActive,
  listB2Files,
  parseB2ErrorBody,
  parseTrackTitleAndArtist,
  pushCatalogManifestToB2,
  renameB2File,
  resolveBucketInfo,
  testB2DownloadCapability,
  uploadFileToB2,
} from './server/b2.ts';
import {
  deleteCachedB2AudioFile,
  deleteLocalAudioFile,
  finalizeB2CacheTempFile,
  getActiveB2Credentials,
  getCachedB2AudioFile,
  getPublicB2Status,
  getStoredB2Config,
  loadTracks,
  resolveSafeB2CachePath,
  resolveSafeLocalAudioPath,
  saveB2CacheBuffer,
  saveLocalAudioBuffer,
  saveStoredB2Config,
  saveTracks,
  updateB2LastSyncedAt,
} from './server/storage.ts';
import {
  deleteLocalCoverFile,
  detectImageMimeFromBuffer,
  extractAudioMetadata,
  findLocalCoverFile,
  generateDeterministicCoverSvg,
  lookupOnlineCoverUrl,
  saveTrackCoverBuffer,
  saveTrackCoverSvg,
} from './server/metadata.ts';
import {
  discoverDlnaDevices,
  dlnaPause,
  dlnaPlay,
  dlnaSetUriAndPlay,
  dlnaSetVolume,
  dlnaStop,
  getLocalLanIpv4,
  probeDlnaFromHostOrUrl,
} from './server/dlna.ts';
import { attachSyncWebSocketServer } from './server/syncRoom.ts';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const ALLOWED_AUDIO_EXTS = new Set(['mp3', 'flac', 'wav', 'ogg', 'm4a', 'aac', 'webm', 'opus']);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 100 * 1024 * 1024 }, // 100 MB
});

function sanitizeCoverUrl(url?: string): string | undefined {
  if (!url || typeof url !== 'string') return undefined;
  const trimmed = url.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith('/')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return undefined;
  }
  return undefined;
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

function normalizeUploadedFileName(rawName: string): string {
  if (!rawName) return `track_${Date.now()}.mp3`;
  // If any character is outside Latin-1 (> 0xFF), Multer already decoded UTF-8 properly.
  let hasHighCodePoint = false;
  let hasLatin1Supplement = false;
  for (let i = 0; i < rawName.length; i += 1) {
    const code = rawName.charCodeAt(i);
    if (code > 0xff) {
      hasHighCodePoint = true;
      break;
    }
    if (code >= 0x80) {
      hasLatin1Supplement = true;
    }
  }
  if (hasHighCodePoint || !hasLatin1Supplement) {
    return rawName;
  }
  const candidate = Buffer.from(rawName, 'latin1').toString('utf8');
  if (!candidate.includes('\ufffd') && candidate !== rawName) {
    return candidate;
  }
  return rawName;
}

function safeDecodeUriComponent(val?: string): string {
  if (!val) return '';
  try {
    return decodeURIComponent(val);
  } catch {
    return val;
  }
}

function getFormatFromFileName(fileName: string): string {
  const ext = fileName.split('.').pop()?.toUpperCase() || 'AUDIO';
  return ext.slice(0, 6);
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

let catalogMutex: Promise<unknown> = Promise.resolve();

function withCatalogLock<T>(task: () => Promise<T>): Promise<T> {
  const run = catalogMutex.then(task, task);
  catalogMutex = run.catch(() => {});
  return run;
}

async function syncCatalogWithB2() {
  return withCatalogLock(async () => {
    const { creds } = getActiveB2Credentials();
    if (!creds) {
      throw new Error('Vui lòng cấu hình Backblaze B2 trước khi đồng bộ.');
    }

    const [{ bucketId, bucketName, files }, cloudManifest, currentTracks] = await Promise.all([
      listB2Files(creds),
      fetchCatalogManifestFromB2(creds),
      Promise.resolve(loadTracks()),
    ]);

    const localTracks = currentTracks.filter((t) => t.source === 'local');
    const existingB2ByFileName = new Map<string, Track>();

    if (cloudManifest) {
      for (const item of cloudManifest) {
        existingB2ByFileName.set(item.fileName, item);
      }
    }
    for (const item of currentTracks) {
      if (item.source === 'b2') {
        const manifestItem = existingB2ByFileName.get(item.fileName);
        if (!manifestItem || (item.updatedAt || '') >= (manifestItem.updatedAt || '')) {
          existingB2ByFileName.set(item.fileName, item);
        }
      }
    }

    const syncedB2Tracks: Track[] = [];
    let addedCount = 0;
    let updatedCount = 0;

    const imageFiles = files.filter((f) => /\.(jpe?g|png|webp)$/i.test(f.fileName));
    const imageMap = new Map<string, (typeof files)[number]>();
    for (const img of imageFiles) {
      imageMap.set(img.fileName.toLowerCase(), img);
    }

    for (const file of files) {
      if (!isAudioFileName(file.fileName)) continue;
      const existing = existingB2ByFileName.get(file.fileName);
      const parsed = parseTrackTitleAndArtist(file.fileName);
      const infoTitle = safeDecodeUriComponent(file.fileInfo?.title);
      const infoArtist = safeDecodeUriComponent(file.fileInfo?.artist);
      const infoAlbum = safeDecodeUriComponent(file.fileInfo?.album);
      const now = new Date().toISOString();

      if (existing) {
        updatedCount += 1;
        syncedB2Tracks.push({
          ...existing,
          b2FileId: file.fileId,
          b2BucketId: bucketId,
          b2BucketName: bucketName,
          fileSize: file.contentLength,
          format: getFormatFromFileName(file.fileName),
          updatedAt: existing.updatedAt || now,
        });
      } else {
        addedCount += 1;
        const newId = `b2-${crypto.randomUUID().slice(0, 8)}`;
        const title = infoTitle || parsed.title;
        const artist = infoArtist || parsed.artist;
        let autoCoverUrl: string | undefined;

        const baseNoExt = file.fileName.replace(/\.[^.]+$/, '').toLowerCase();
        const folder = file.fileName.includes('/')
          ? file.fileName.slice(0, file.fileName.lastIndexOf('/') + 1).toLowerCase()
          : '';
        const matchedImg =
          imageMap.get(`${baseNoExt}.jpg`) ||
          imageMap.get(`${baseNoExt}.jpeg`) ||
          imageMap.get(`${baseNoExt}.png`) ||
          imageMap.get(`${baseNoExt}.webp`) ||
          (folder ? imageMap.get(`${folder}cover.jpg`) || imageMap.get(`${folder}folder.jpg`) : undefined);

        if (matchedImg) {
          const imgRes = await downloadB2FileStream(creds, {
            fileId: matchedImg.fileId,
            fileName: matchedImg.fileName,
          }).catch(() => null);
          if (imgRes && imgRes.ok) {
            const imgBuf = Buffer.from(await imgRes.arrayBuffer());
            const mime = detectImageMimeFromBuffer(imgBuf);
            if (mime) {
              saveTrackCoverBuffer(newId, imgBuf, mime);
              autoCoverUrl = `/api/tracks/${newId}/cover?v=${Date.now()}`;
            }
          }
        }

        let extractedTitle = title;
        let extractedArtist = artist;
        let extractedAlbum = infoAlbum || 'Backblaze B2';
        let extractedLyrics: string | undefined;

        if (!autoCoverUrl) {
          const headRes = await downloadB2FileStream(creds, {
            fileId: file.fileId,
            fileName: file.fileName,
            rangeHeader: 'bytes=0-524287',
          }).catch(() => null);
          if (headRes && (headRes.ok || headRes.status === 206)) {
            const headBuf = Buffer.from(await headRes.arrayBuffer());
            const meta = extractAudioMetadata(headBuf, file.fileName);
            if (meta.title && !infoTitle) extractedTitle = meta.title;
            if (meta.artist && !infoArtist) extractedArtist = meta.artist;
            if (meta.album && !infoAlbum) extractedAlbum = meta.album;
            if (meta.lyrics) extractedLyrics = meta.lyrics;
            if (meta.coverBuffer && meta.coverMime) {
              saveTrackCoverBuffer(newId, meta.coverBuffer, meta.coverMime);
              autoCoverUrl = `/api/tracks/${newId}/cover?v=${Date.now()}`;
            }
          }
        }

        if (!autoCoverUrl) {
          autoCoverUrl = await lookupOnlineCoverUrl(extractedTitle, extractedArtist);
        }

        syncedB2Tracks.push({
          id: newId,
          title: extractedTitle,
          artist: extractedArtist,
          album: extractedAlbum,
          duration: 0,
          format: getFormatFromFileName(file.fileName),
          fileName: file.fileName,
          fileSize: file.contentLength,
          source: 'b2',
          b2FileId: file.fileId,
          b2BucketId: bucketId,
          b2BucketName: bucketName,
          coverUrl: autoCoverUrl,
          lyrics: extractedLyrics,
          createdAt: new Date(file.uploadTimestamp || Date.now()).toISOString(),
          updatedAt: now,
        });
      }
    }

    syncedB2Tracks.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));

    const merged = [...syncedB2Tracks, ...localTracks];
    saveTracks(merged);
    await pushCatalogManifestToB2(creds, merged).catch(() => {});
    const totalBucketBytes = files.reduce((sum, f) => sum + (f.contentLength || 0), 0);
    const syncedAudioBytes = syncedB2Tracks.reduce((sum, t) => sum + (t.fileSize || 0), 0);
    updateB2LastSyncedAt({
      keyId: creds.keyId,
      bucketId,
      bucketName,
      bucketExtraBytes: Math.max(0, totalBucketBytes - syncedAudioBytes),
    });

    return {
      tracks: merged,
      b2Status: getPublicB2Status(merged),
      bucketName,
      summary: {
        b2Count: syncedB2Tracks.length,
        addedCount,
        updatedCount,
      },
    };
  });
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));

  // Ensure initial demo tracks exist on startup
  loadTracks();
  if (getActiveB2Credentials().creds) {
    syncCatalogWithB2().catch((err) => {
      console.warn('Initial Backblaze B2 auto-sync skipped:', err instanceof Error ? err.message : err);
    });
  }

  // Global CORS for /api/* (supports Android APK / Capacitor WebView & Chromecast)
  app.use('/api', (req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, Range');
    res.setHeader('Access-Control-Expose-Headers', 'Content-Length, Content-Range, Accept-Ranges');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  // ---------------- Public Endpoints ----------------

  app.get('/api/health', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, service: 'tnhac' });
  });

  // ---------------- DLNA / UPnP Discovery & Control ----------------

  app.get('/api/dlna/discover', async (_req: Request, res: Response) => {
    try {
      const devices = await discoverDlnaDevices(2000);
      res.json({ devices });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Không thể quét thiết bị DLNA/UPnP.',
      });
    }
  });

  app.post('/api/dlna/probe', async (req: Request, res: Response) => {
    try {
      const address = typeof req.body?.address === 'string' ? req.body.address.trim() : '';
      if (!address) {
        res.status(400).json({ error: 'Vui lòng nhập địa chỉ IP hoặc URL thiết bị DLNA.' });
        return;
      }
      const device = await probeDlnaFromHostOrUrl(address);
      if (!device) {
        res.status(404).json({
          error: 'Không tìm thấy dịch vụ DLNA/UPnP AVTransport tại địa chỉ này.',
        });
        return;
      }
      res.json({ device });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Kiểm tra thiết bị DLNA thất bại.',
      });
    }
  });

  app.post('/api/dlna/play', async (req: Request, res: Response) => {
    try {
      const avTransportControlUrl =
        typeof req.body?.avTransportControlUrl === 'string'
          ? req.body.avTransportControlUrl.trim()
          : '';
      const rawAudioUrl =
        typeof req.body?.audioUrl === 'string' ? req.body.audioUrl.trim() : '';
      if (!avTransportControlUrl || !rawAudioUrl) {
        res.status(400).json({ error: 'Thiếu URL điều khiển DLNA hoặc URL luồng nhạc.' });
        return;
      }

      const lanIp = getLocalLanIpv4();
      const hostHeader = req.get('host') || `127.0.0.1:${PORT}`;
      const baseOrigin =
        lanIp && /^(localhost|127\.0\.0\.1)/i.test(hostHeader)
          ? `http://${lanIp}:${PORT}`
          : `${req.protocol}://${hostHeader}`;

      const audioUrl = rawAudioUrl.startsWith('/')
        ? `${baseOrigin}${rawAudioUrl}`
        : rawAudioUrl;
      const rawCoverUrl =
        typeof req.body?.coverUrl === 'string' ? req.body.coverUrl.trim() : '';
      const coverUrl = rawCoverUrl.startsWith('/')
        ? `${baseOrigin}${rawCoverUrl}`
        : rawCoverUrl || undefined;

      await dlnaSetUriAndPlay({
        avTransportControlUrl,
        audioUrl,
        title: typeof req.body?.title === 'string' ? req.body.title : 'TNhac',
        artist: typeof req.body?.artist === 'string' ? req.body.artist : 'TNhac',
        album: typeof req.body?.album === 'string' ? req.body.album : 'TNhac',
        coverUrl,
        mimeType: typeof req.body?.mimeType === 'string' ? req.body.mimeType : 'audio/mpeg',
      });
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Không thể phát nhạc qua DLNA/UPnP.',
      });
    }
  });

  app.post('/api/dlna/resume', async (req: Request, res: Response) => {
    try {
      const avTransportControlUrl =
        typeof req.body?.avTransportControlUrl === 'string'
          ? req.body.avTransportControlUrl.trim()
          : '';
      if (!avTransportControlUrl) {
        res.status(400).json({ error: 'Thiếu URL điều khiển DLNA.' });
        return;
      }
      await dlnaPlay(avTransportControlUrl);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Không thể tiếp tục phát DLNA.',
      });
    }
  });

  app.post('/api/dlna/pause', async (req: Request, res: Response) => {
    try {
      const avTransportControlUrl =
        typeof req.body?.avTransportControlUrl === 'string'
          ? req.body.avTransportControlUrl.trim()
          : '';
      if (!avTransportControlUrl) {
        res.status(400).json({ error: 'Thiếu URL điều khiển DLNA.' });
        return;
      }
      await dlnaPause(avTransportControlUrl);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Không thể tạm dừng DLNA.',
      });
    }
  });

  app.post('/api/dlna/stop', async (req: Request, res: Response) => {
    try {
      const avTransportControlUrl =
        typeof req.body?.avTransportControlUrl === 'string'
          ? req.body.avTransportControlUrl.trim()
          : '';
      if (!avTransportControlUrl) {
        res.status(400).json({ error: 'Thiếu URL điều khiển DLNA.' });
        return;
      }
      await dlnaStop(avTransportControlUrl);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Không thể dừng DLNA.',
      });
    }
  });

  app.post('/api/dlna/volume', async (req: Request, res: Response) => {
    try {
      const renderingControlUrl =
        typeof req.body?.renderingControlUrl === 'string'
          ? req.body.renderingControlUrl.trim()
          : '';
      const volume = Number(req.body?.volume);
      if (!renderingControlUrl || !Number.isFinite(volume)) {
        res.status(400).json({ error: 'Thiếu thông tin điều chỉnh âm lượng DLNA.' });
        return;
      }
      await dlnaSetVolume(renderingControlUrl, volume);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Không thể chỉnh âm lượng DLNA.',
      });
    }
  });

  app.get('/api/tracks', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const shouldSync = req.query.sync === '1' || req.query.sync === 'true';
    const { creds } = getActiveB2Credentials();

    if (shouldSync && creds) {
      try {
        const result = await syncCatalogWithB2();
        res.json({ tracks: result.tracks, b2Status: result.b2Status });
        return;
      } catch {
        // Fallback softly to local catalog if B2 is temporarily unreachable
      }
    }

    const tracks = loadTracks();
    const b2Status = getPublicB2Status();
    res.json({ tracks, b2Status });
  });

  function serveAudioFileWithRange(
    req: Request,
    res: Response,
    filePath: string,
    mimeType: string
  ): void {
    const stat = fs.statSync(filePath);
    const total = stat.size;
    const range = req.headers.range;

    if (range) {
      const match = /bytes=(\d*)-(\d*)/.exec(range);
      if (!match) {
        res.status(200);
        res.setHeader('Accept-Ranges', 'bytes');
        res.setHeader('Content-Length', String(total));
        res.setHeader('Content-Type', mimeType);
        res.setHeader('Cache-Control', 'private, max-age=3600');
        fs.createReadStream(filePath).pipe(res);
        return;
      }

      const startStr = match[1];
      const endStr = match[2];
      let start = startStr ? Number(startStr) : 0;
      let end = endStr ? Math.min(Number(endStr), total - 1) : total - 1;
      if (!startStr && endStr) {
        const suffixLen = Number(endStr);
        start = Math.max(0, total - suffixLen);
        end = total - 1;
      }

      if (Number.isNaN(start) || Number.isNaN(end) || start > end || start < 0 || start >= total) {
        res.status(416).setHeader('Content-Range', `bytes */${total}`).end();
        return;
      }

      res.status(206);
      res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Content-Length', String(end - start + 1));
      res.setHeader('Content-Type', mimeType);
      res.setHeader('Cache-Control', 'private, max-age=3600');
      fs.createReadStream(filePath, { start, end }).pipe(res);
    } else {
      res.status(200);
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Content-Length', String(total));
      res.setHeader('Content-Type', mimeType);
      res.setHeader('Cache-Control', 'private, max-age=3600');
      fs.createReadStream(filePath).pipe(res);
    }
  }

  app.get('/api/tracks/:id/cover', async (req: Request, res: Response) => {
    try {
      const tracks = loadTracks();
      const track = tracks.find((t) => t.id === req.params.id);
      if (!track) {
        res.status(404).end();
        return;
      }

      const cached = findLocalCoverFile(track.id);
      if (cached) {
        res.setHeader('Content-Type', cached.mime);
        res.setHeader('Cache-Control', 'public, max-age=86400');
        fs.createReadStream(cached.path).pipe(res);
        return;
      }

      // Attempt lazy embedded cover extraction from first 512 KB of audio
      let headBuf: Buffer | null = null;
      let probeBlockedByCap = false;

      if (track.source === 'b2') {
        const cachedAudio = getCachedB2AudioFile(track.id, track.fileSize);
        if (cachedAudio) {
          try {
            const fd = fs.openSync(cachedAudio.path, 'r');
            const buf = Buffer.alloc(524288);
            const bytesRead = fs.readSync(fd, buf, 0, 524288, 0);
            fs.closeSync(fd);
            headBuf = buf.subarray(0, bytesRead);
          } catch {
            headBuf = null;
          }
        } else if (!isB2DownloadCapCooldownActive()) {
          const { creds } = getActiveB2Credentials();
          if (creds) {
            const b2Res = await downloadB2FileStream(creds, {
              fileId: track.b2FileId,
              fileName: track.fileName,
              rangeHeader: 'bytes=0-524287',
            }).catch(() => null);
            if (b2Res && (b2Res.ok || b2Res.status === 206)) {
              headBuf = Buffer.from(await b2Res.arrayBuffer());
            } else if (b2Res) {
              const parsedErr = await parseB2ErrorBody(b2Res);
              if (parsedErr.code === 'download_cap_exceeded') {
                formatB2DownloadError(b2Res.status, parsedErr);
                probeBlockedByCap = true;
              }
            }
          }
        } else {
          probeBlockedByCap = true;
        }
      } else {
        try {
          const localPath = resolveSafeLocalAudioPath(track.fileName);
          if (fs.existsSync(localPath)) {
            const fd = fs.openSync(localPath, 'r');
            const buf = Buffer.alloc(524288);
            const bytesRead = fs.readSync(fd, buf, 0, 524288, 0);
            fs.closeSync(fd);
            headBuf = buf.subarray(0, bytesRead);
          }
        } catch {
          headBuf = null;
        }
      }

      if (headBuf) {
        const meta = extractAudioMetadata(headBuf, track.fileName);
        if (meta.coverBuffer && meta.coverMime) {
          saveTrackCoverBuffer(track.id, meta.coverBuffer, meta.coverMime);
          res.setHeader('Content-Type', meta.coverMime);
          res.setHeader('Cache-Control', 'public, max-age=86400');
          res.send(meta.coverBuffer);
          return;
        }
      }

      // Fallback to crisp deterministic SVG cover and cache it when header probe completed cleanly
      const svgDataUrl = generateDeterministicCoverSvg(track.title, track.artist);
      const svgText = decodeURIComponent(svgDataUrl.replace('data:image/svg+xml;utf8,', ''));
      if (headBuf && !probeBlockedByCap) {
        saveTrackCoverSvg(track.id, svgText);
      }
      res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
      res.setHeader('Cache-Control', probeBlockedByCap ? 'public, max-age=600' : 'public, max-age=86400');
      res.send(svgText);
    } catch {
      res.status(500).end();
    }
  });

  app.get('/api/tracks/:id/stream', async (req: Request, res: Response) => {
    try {
      const tracks = loadTracks();
      const track = tracks.find((t) => t.id === req.params.id);
      if (!track) {
        res.status(404).json({ error: 'Không tìm thấy bài hát.' });
        return;
      }

      if (track.source === 'b2') {
        const mimeType = getMimeType(track.fileName);
        const cachedAudio = getCachedB2AudioFile(track.id, track.fileSize);
        if (cachedAudio) {
          serveAudioFileWithRange(req, res, cachedAudio.path, mimeType);
          return;
        }

        const { creds } = getActiveB2Credentials();
        if (!creds) {
          res.status(503).json({ error: 'Chưa cấu hình Backblaze B2 để phát bài hát này.' });
          return;
        }

        const rangeHeader = typeof req.headers.range === 'string' ? req.headers.range : undefined;
        const b2Res = await downloadB2FileStream(creds, {
          fileId: track.b2FileId,
          fileName: track.fileName,
          rangeHeader,
        });

        if (!b2Res.ok && b2Res.status !== 206) {
          const parsedErr = await parseB2ErrorBody(b2Res);
          const formatted = formatB2DownloadError(b2Res.status, parsedErr);
          res.status(formatted.httpStatus).json({
            code: formatted.code,
            error: formatted.error,
          });
          return;
        }

        res.status(b2Res.status);
        const rawUpstreamType = (b2Res.headers.get('content-type') || '')
          .split(';')[0]
          .trim()
          .toLowerCase();
        const contentType = rawUpstreamType.startsWith('audio/') ? rawUpstreamType : mimeType;
        const contentLength = b2Res.headers.get('content-length');
        const contentRange = b2Res.headers.get('content-range');
        const acceptRanges = b2Res.headers.get('accept-ranges') || 'bytes';

        res.setHeader('Content-Type', contentType);
        res.setHeader('Accept-Ranges', acceptRanges);
        res.setHeader('Cache-Control', 'private, max-age=3600');
        if (contentLength) res.setHeader('Content-Length', contentLength);
        if (contentRange) res.setHeader('Content-Range', contentRange);

        if (!b2Res.body) {
          res.end();
          return;
        }

        // Cache complete B2 audio streams (200 OK or full-file 206 bytes 0-(total-1)/total) to disk
        // so replays, seeks, and multi-device sync avoid repeating Class B download quota.
        const MAX_CACHE_FILE_BYTES = 50 * 1024 * 1024;
        let expectedFullBytes: number | null = null;
        if (b2Res.status === 200) {
          const parsedLen = Number(contentLength || track.fileSize || 0);
          if (parsedLen > 0 && parsedLen <= MAX_CACHE_FILE_BYTES) {
            expectedFullBytes = parsedLen;
          }
        } else if (b2Res.status === 206 && contentRange) {
          const crMatch = /^bytes\s+0-(\d+)\/(\d+)$/i.exec(contentRange.trim());
          if (crMatch) {
            const endByte = Number(crMatch[1]);
            const totalBytes = Number(crMatch[2]);
            if (totalBytes > 0 && endByte + 1 === totalBytes && totalBytes <= MAX_CACHE_FILE_BYTES) {
              expectedFullBytes = totalBytes;
            }
          }
        }

        let cacheTmpPath: string | null = null;
        let cacheStream: fs.WriteStream | null = null;
        let writtenCacheBytes = 0;
        if (expectedFullBytes !== null) {
          try {
            cacheTmpPath = `${resolveSafeB2CachePath(track.id)}.${crypto.randomBytes(4).toString('hex')}.tmp`;
            cacheStream = fs.createWriteStream(cacheTmpPath);
          } catch {
            cacheTmpPath = null;
            cacheStream = null;
          }
        }

        const cleanupCacheTmp = () => {
          if (cacheStream) {
            cacheStream.destroy();
            cacheStream = null;
          }
          if (cacheTmpPath && fs.existsSync(cacheTmpPath)) {
            try {
              fs.unlinkSync(cacheTmpPath);
            } catch {
              // Ignore temp cleanup errors
            }
            cacheTmpPath = null;
          }
        };

        const reader = b2Res.body.getReader();
        let clientClosed = false;
        req.on('close', () => {
          clientClosed = true;
          reader.cancel().catch(() => {});
          cleanupCacheTmp();
        });

        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            if (value && value.byteLength > 0) {
              const chunk = Buffer.from(value);
              res.write(chunk);
              if (cacheStream) {
                writtenCacheBytes += chunk.byteLength;
                cacheStream.write(chunk);
              }
            }
          }
          res.end();

          if (
            !clientClosed &&
            cacheStream &&
            cacheTmpPath &&
            expectedFullBytes !== null &&
            writtenCacheBytes === expectedFullBytes
          ) {
            const activeStream = cacheStream;
            const activeTmp = cacheTmpPath;
            cacheStream = null;
            cacheTmpPath = null;
            activeStream.end(() => {
              finalizeB2CacheTempFile(track.id, activeTmp);
            });
          } else {
            cleanupCacheTmp();
          }
        } catch (streamErr) {
          cleanupCacheTmp();
          throw streamErr;
        }
        return;
      }

      // Local audio stream with strict path confinement and Range support
      const filePath = resolveSafeLocalAudioPath(track.fileName);
      if (!fs.existsSync(filePath)) {
        res.status(404).json({ error: 'Tệp âm thanh nội bộ không tồn tại.' });
        return;
      }

      serveAudioFileWithRange(req, res, filePath, getMimeType(track.fileName));
    } catch (err) {
      console.error('Stream error:', err);
      if (!res.headersSent) {
        res.status(500).json({ error: 'Lỗi phát luồng âm thanh.' });
      }
    }
  });

  // ---------------- Admin Auth Endpoints ----------------

  app.post('/api/admin/login', async (req: Request, res: Response) => {
    const username = typeof req.body?.username === 'string' ? req.body.username : 'admin';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!password) {
      res.status(400).json({ error: 'Vui lòng nhập mật khẩu quản trị.' });
      return;
    }

    if (!verifyAdminCredentials(username, password)) {
      res.status(401).json({ error: 'Mật khẩu sai' });
      return;
    }

    const session = signAdminToken(username.trim() || 'admin');

    clearB2SessionCache();
    const { creds } = getActiveB2Credentials();
    let tracks = loadTracks();
    let b2Status = getPublicB2Status();
    let b2Synced = false;
    let syncMessage = '';
    let syncError = '';

    if (creds) {
      try {
        const result = await syncCatalogWithB2();
        tracks = result.tracks;
        b2Status = result.b2Status;
        b2Synced = true;
        syncMessage = `Đã tự động nạp cấu hình Backblaze B2 từ tệp cấu hình và đồng bộ ${result.summary.b2Count} bài hát (${result.bucketName}).`;
      } catch (err) {
        syncError =
          err instanceof Error ? err.message : 'Không thể tự đồng bộ Backblaze B2 lúc đăng nhập.';
      }
    }

    res.json({
      token: session.token,
      expiresAt: session.expiresAt,
      username: username.trim() || 'admin',
      b2Status,
      tracks,
      b2Synced,
      syncMessage,
      syncError,
    });
  });

  app.get('/api/admin/session', (req: Request, res: Response) => {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
      res.json({ authenticated: false });
      return;
    }
    const payload = verifyAdminToken(authHeader.slice(7).trim());
    if (!payload) {
      res.json({ authenticated: false });
      return;
    }
    res.json({ authenticated: true, username: payload.sub });
  });

  app.post('/api/admin/change-password', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword.trim() : '';
    if (!/^\d{4}$/.test(newPassword)) {
      res.status(400).json({ error: 'Mật khẩu quản trị phải gồm đúng 4 chữ số (0-9).' });
      return;
    }
    updateAdminPasswordInTxt(newPassword);
    res.json({ ok: true, message: 'Đã cập nhật mật khẩu quản trị trong tệp cấu hình.' });
  });

  // ---------------- Backblaze B2 Admin Endpoints ----------------

  app.get('/api/admin/b2-config', requireAdmin, (_req: Request, res: Response) => {
    res.json({ b2Status: getPublicB2Status() });
  });

  app.post('/api/admin/b2-config', requireAdmin, async (req: Request, res: Response) => {
    try {
      const existing = getStoredB2Config();
      const active = getActiveB2Credentials().creds;
      const keyId =
        typeof req.body?.keyId === 'string' && req.body.keyId.trim()
          ? req.body.keyId.trim()
          : active?.keyId || existing?.keyId || process.env.B2_KEY_ID?.trim() || '';
      const applicationKey =
        typeof req.body?.applicationKey === 'string' && req.body.applicationKey.trim()
          ? req.body.applicationKey.trim()
          : active?.applicationKey ||
            existing?.applicationKey ||
            process.env.B2_APPLICATION_KEY?.trim() ||
            '';
      const bucketName =
        typeof req.body?.bucketName === 'string'
          ? req.body.bucketName.trim()
          : active?.bucketName || existing?.bucketName || process.env.B2_BUCKET_NAME?.trim() || '';
      const bucketId =
        typeof req.body?.bucketId === 'string'
          ? req.body.bucketId.trim()
          : active?.bucketId || existing?.bucketId || process.env.B2_BUCKET_ID?.trim() || '';

      if (!keyId || !applicationKey) {
        res.status(400).json({ error: 'Vui lòng nhập đầy đủ Key ID và Application Key của Backblaze B2.' });
        return;
      }

      clearB2SessionCache();
      const resolved = await resolveBucketInfo({
        keyId,
        applicationKey,
        bucketId,
        bucketName,
      });

      saveStoredB2Config({
        keyId,
        applicationKey,
        bucketId: resolved.bucketId,
        bucketName: resolved.bucketName,
        lastSyncedAt: existing?.lastSyncedAt,
      });

      updateB2ConfigInAdminTxt({
        keyId,
        applicationKey,
        bucketId: resolved.bucketId,
        bucketName: resolved.bucketName,
      });

      res.json({
        ok: true,
        b2Status: getPublicB2Status(),
        message: `Đã kết nối thành công với Bucket "${resolved.bucketName}".`,
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Không thể xác thực cấu hình Backblaze B2.',
      });
    }
  });

  app.post('/api/admin/b2-test', requireAdmin, async (_req: Request, res: Response) => {
    try {
      const { creds } = getActiveB2Credentials();
      if (!creds) {
        res.status(400).json({ error: 'Chưa cấu hình khóa Backblaze B2.' });
        return;
      }
      clearB2SessionCache();
      const resolved = await resolveBucketInfo(creds);
      const sampleB2Track = loadTracks().find((t) => t.source === 'b2');
      if (sampleB2Track) {
        const dlCheck = await testB2DownloadCapability(creds, {
          fileId: sampleB2Track.b2FileId,
          fileName: sampleB2Track.fileName,
        });
        if (!dlCheck.ok) {
          res.status(403).json({
            ok: false,
            authOk: true,
            code: dlCheck.code,
            bucketId: resolved.bucketId,
            bucketName: resolved.bucketName,
            error: `Xác thực thành công (${resolved.bucketName}) nhưng KHÔNG thể phát nhạc: ${dlCheck.error}`,
          });
          return;
        }
      }
      res.json({
        ok: true,
        bucketId: resolved.bucketId,
        bucketName: resolved.bucketName,
        message: `Kết nối & phát luồng ổn định tới Backblaze B2 (${resolved.bucketName}).`,
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Kiểm tra kết nối Backblaze B2 thất bại.',
      });
    }
  });

  app.post('/api/admin/b2-sync', requireAdmin, async (_req: Request, res: Response) => {
    try {
      clearB2SessionCache();
      const result = await syncCatalogWithB2();
      res.json({
        ok: true,
        tracks: result.tracks,
        b2Status: result.b2Status,
        summary: result.summary,
        message: `Đã tự động cập nhật ${result.summary.b2Count} bài hát từ Backblaze B2 (${result.bucketName}).`,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Đồng bộ Backblaze B2 thất bại.',
      });
    }
  });

  app.post('/api/admin/b2-reload-txt', requireAdmin, async (_req: Request, res: Response) => {
    try {
      const txtB2 = readB2ConfigFromAdminTxt();
      if (!txtB2.keyId || !txtB2.applicationKey) {
        res.status(400).json({
          error: 'Tệp data/admin.txt chưa có đầy đủ b2_key_id và b2_application_key.',
        });
        return;
      }

      clearB2SessionCache();
      const existing = getStoredB2Config();
      const resolved = await resolveBucketInfo({
        keyId: txtB2.keyId,
        applicationKey: txtB2.applicationKey,
        bucketId: txtB2.bucketId,
        bucketName: txtB2.bucketName,
      });

      saveStoredB2Config({
        keyId: txtB2.keyId,
        applicationKey: txtB2.applicationKey,
        bucketId: resolved.bucketId,
        bucketName: resolved.bucketName,
        lastSyncedAt: existing?.lastSyncedAt,
      });

      const result = await syncCatalogWithB2();
      res.json({
        ok: true,
        tracks: result.tracks,
        b2Status: result.b2Status,
        summary: result.summary,
        message: `Đã lấy cấu hình Backblaze B2 từ data/admin.txt và cập nhật ${result.summary.b2Count} bài hát (${result.bucketName}).`,
      });
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error
            ? err.message
            : 'Không thể nạp cấu hình Backblaze B2 từ data/admin.txt.',
      });
    }
  });

  // ---------------- Track Upload / Edit / Delete ----------------

  app.post('/api/tracks', requireAdmin, upload.single('audio'), async (req: Request, res: Response) => {
    try {
      const file = req.file;
      if (!file) {
        res.status(400).json({ error: 'Vui lòng chọn tệp âm thanh để tải lên.' });
        return;
      }

      const originalName = normalizeUploadedFileName(file.originalname);
      const ext = originalName.split('.').pop()?.toLowerCase() || '';
      if (!ALLOWED_AUDIO_EXTS.has(ext)) {
        res.status(400).json({
          error: 'Định dạng không hỗ trợ. Vui lòng chọn MP3, FLAC, WAV, OGG, M4A hoặc AAC.',
        });
        return;
      }

      const parsed = parseTrackTitleAndArtist(originalName);
      const embeddedMeta = extractAudioMetadata(file.buffer, originalName);

      const rawTitleInput = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
      const rawArtistInput = typeof req.body?.artist === 'string' ? req.body.artist.trim() : '';
      const rawAlbumInput = typeof req.body?.album === 'string' ? req.body.album.trim() : '';

      const title = (rawTitleInput || embeddedMeta.title || parsed.title).slice(0, 160);
      const artist = (rawArtistInput || embeddedMeta.artist || parsed.artist).slice(0, 120);
      const album = (rawAlbumInput || embeddedMeta.album || 'Bộ sưu tập cá nhân').slice(0, 120);
      const lyrics =
        typeof req.body?.lyrics === 'string' && req.body.lyrics.trim()
          ? req.body.lyrics.trim().slice(0, 12000)
          : embeddedMeta.lyrics?.slice(0, 12000);
      let coverUrl = sanitizeCoverUrl(req.body?.coverUrl);
      const duration = Number(req.body?.duration) > 0 ? Number(req.body.duration) : 0;
      const targetStorage = req.body?.target === 'local' ? 'local' : 'auto';

      const result = await withCatalogLock(async () => {
        const { creds } = getActiveB2Credentials();
        const now = new Date().toISOString();
        const tracks = loadTracks();

        if (creds && targetStorage !== 'local') {
          const trackId = `b2-${crypto.randomUUID().slice(0, 8)}`;
          if (!coverUrl && embeddedMeta.coverBuffer && embeddedMeta.coverMime) {
            saveTrackCoverBuffer(trackId, embeddedMeta.coverBuffer, embeddedMeta.coverMime);
            coverUrl = `/api/tracks/${trackId}/cover?v=${Date.now()}`;
          } else if (!coverUrl) {
            coverUrl = await lookupOnlineCoverUrl(title, artist);
          }

          const cleanObjectName = sanitizeB2FileName(
            typeof req.body?.fileName === 'string' && req.body.fileName.trim()
              ? req.body.fileName.trim()
              : originalName
          );
          const { bucketId, bucketName } = await resolveBucketInfo(creds);
          const b2Entry = await uploadFileToB2(creds, {
            fileName: cleanObjectName,
            buffer: file.buffer,
            contentType: file.mimetype || getMimeType(cleanObjectName),
            fileInfo: {
              title,
              artist,
              album,
            },
          });

          const newTrack: Track = {
            id: trackId,
            title,
            artist,
            album,
            duration,
            format: getFormatFromFileName(cleanObjectName),
            fileName: b2Entry.fileName,
            fileSize: b2Entry.contentLength || file.size,
            source: 'b2',
            b2FileId: b2Entry.fileId,
            b2BucketId: bucketId,
            b2BucketName: bucketName,
            coverUrl,
            lyrics,
            createdAt: now,
            updatedAt: now,
          };

          for (const existing of tracks) {
            if (existing.source === 'b2' && existing.fileName === b2Entry.fileName) {
              deleteLocalCoverFile(existing.id);
              deleteCachedB2AudioFile(existing.id);
            }
          }

          saveB2CacheBuffer(trackId, file.buffer);

          const updatedTracks = [
            newTrack,
            ...tracks.filter((t) => !(t.source === 'b2' && t.fileName === b2Entry.fileName)),
          ];
          saveTracks(updatedTracks);
          await pushCatalogManifestToB2(creds, updatedTracks).catch(() => {});
          updateB2LastSyncedAt();

          return {
            track: newTrack,
            tracks: updatedTracks,
            b2Status: getPublicB2Status(),
            message: `Đã tải "${title}" lên Backblaze B2 thành công.`,
          };
        }

        // Local fallback when Backblaze B2 is not configured yet
        const trackId = `local-${crypto.randomUUID().slice(0, 8)}`;
        if (!coverUrl && embeddedMeta.coverBuffer && embeddedMeta.coverMime) {
          saveTrackCoverBuffer(trackId, embeddedMeta.coverBuffer, embeddedMeta.coverMime);
          coverUrl = `/api/tracks/${trackId}/cover?v=${Date.now()}`;
        } else if (!coverUrl) {
          coverUrl = await lookupOnlineCoverUrl(title, artist);
        }

        const savedFileName = saveLocalAudioBuffer(originalName, file.buffer);
        const newTrack: Track = {
          id: trackId,
          title,
          artist,
          album,
          duration,
          format: getFormatFromFileName(savedFileName),
          fileName: savedFileName,
          fileSize: file.size,
          source: 'local',
          coverUrl,
          lyrics,
          createdAt: now,
          updatedAt: now,
        };

        const updatedTracks = [newTrack, ...tracks];
        saveTracks(updatedTracks);

        return {
          track: newTrack,
          tracks: updatedTracks,
          b2Status: getPublicB2Status(),
          message: creds
            ? `Đã lưu "${title}" vào kho nội bộ.`
            : `Đã lưu "${title}" vào kho nội bộ (chưa kết nối Backblaze B2).`,
        };
      });

      res.status(201).json(result);
    } catch (err) {
      console.error('Upload error:', err);
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Tải nhạc lên thất bại.',
      });
    }
  });

  app.post('/api/tracks/:id/push-b2', requireAdmin, async (req: Request, res: Response) => {
    try {
      const result = await withCatalogLock(async () => {
        const { creds } = getActiveB2Credentials();
        if (!creds) {
          return { status: 400, body: { error: 'Chưa cấu hình Backblaze B2.' } };
        }

        const tracks = loadTracks();
        const idx = tracks.findIndex((t) => t.id === req.params.id);
        if (idx === -1) {
          return { status: 404, body: { error: 'Không tìm thấy bài hát.' } };
        }

        const track = tracks[idx];
        if (track.source === 'b2') {
          return {
            status: 200,
            body: {
              track,
              tracks,
              b2Status: getPublicB2Status(),
              message: 'Bài hát đã được đồng bộ trên Backblaze B2.',
            },
          };
        }

        const localPath = resolveSafeLocalAudioPath(track.fileName);
        if (!fs.existsSync(localPath)) {
          return { status: 404, body: { error: 'Không tìm thấy tệp nội bộ để đẩy lên Backblaze B2.' } };
        }

        const buffer = fs.readFileSync(localPath);
        const { bucketId, bucketName } = await resolveBucketInfo(creds);
        const b2FileName = sanitizeB2FileName(track.fileName.replace(/^\d+_/, ''));
        const b2Entry = await uploadFileToB2(creds, {
          fileName: b2FileName,
          buffer,
          contentType: getMimeType(b2FileName),
          fileInfo: {
            title: track.title,
            artist: track.artist,
            album: track.album,
          },
        });

        deleteLocalAudioFile(track.fileName);
        saveB2CacheBuffer(track.id, buffer);

        const updatedTrack: Track = {
          ...track,
          source: 'b2',
          fileName: b2Entry.fileName,
          fileSize: b2Entry.contentLength || buffer.byteLength,
          b2FileId: b2Entry.fileId,
          b2BucketId: bucketId,
          b2BucketName: bucketName,
          updatedAt: new Date().toISOString(),
        };

        tracks[idx] = updatedTrack;
        saveTracks(tracks);
        await pushCatalogManifestToB2(creds, tracks).catch(() => {});
        updateB2LastSyncedAt();

        return {
          status: 200,
          body: {
            track: updatedTrack,
            tracks,
            b2Status: getPublicB2Status(),
            message: `Đã đẩy "${track.title}" lên Backblaze B2.`,
          },
        };
      });

      res.status(result.status).json(result.body);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Đẩy bài hát lên Backblaze B2 thất bại.',
      });
    }
  });

  app.patch('/api/tracks/:id', requireAdmin, async (req: Request, res: Response) => {
    try {
      const result = await withCatalogLock(async () => {
        const tracks = loadTracks();
        const idx = tracks.findIndex((t) => t.id === req.params.id);
        if (idx === -1) {
          return { status: 404, body: { error: 'Không tìm thấy bài hát.' } };
        }

        const current = tracks[idx];
        const nextTitle =
          typeof req.body?.title === 'string' && req.body.title.trim()
            ? req.body.title.trim().slice(0, 160)
            : current.title;
        const nextArtist =
          typeof req.body?.artist === 'string' && req.body.artist.trim()
            ? req.body.artist.trim().slice(0, 120)
            : current.artist;
        const nextAlbum =
          typeof req.body?.album === 'string' && req.body.album.trim()
            ? req.body.album.trim().slice(0, 120)
            : current.album;
        const nextLyrics =
          typeof req.body?.lyrics === 'string'
            ? req.body.lyrics.trim().slice(0, 12000) || undefined
            : current.lyrics;
        const nextCoverUrl =
          req.body?.coverUrl === ''
            ? undefined
            : req.body?.coverUrl !== undefined
              ? sanitizeCoverUrl(req.body.coverUrl)
              : current.coverUrl;
        const nextDuration =
          typeof req.body?.duration === 'number' && req.body.duration > 0
            ? req.body.duration
            : current.duration;

        let nextFileName = current.fileName;
        let nextB2FileId = current.b2FileId;

        if (
          current.source === 'b2' &&
          typeof req.body?.fileName === 'string' &&
          req.body.fileName.trim() &&
          sanitizeB2FileName(req.body.fileName) !== current.fileName
        ) {
          const { creds } = getActiveB2Credentials();
          if (!creds || !current.b2FileId) {
            return {
              status: 400,
              body: { error: 'Cần kết nối Backblaze B2 để đổi tên tệp trên đám mây.' },
            };
          }
          const targetFileName = sanitizeB2FileName(req.body.fileName);
          const copied = await renameB2File(creds, {
            sourceFileId: current.b2FileId,
            oldFileName: current.fileName,
            newFileName: targetFileName,
            contentType: getMimeType(targetFileName),
            fileInfo: {
              title: encodeURIComponent(nextTitle),
              artist: encodeURIComponent(nextArtist),
              album: encodeURIComponent(nextAlbum),
            },
          });
          nextFileName = copied.fileName;
          nextB2FileId = copied.fileId;
        }

        const updated: Track = {
          ...current,
          title: nextTitle,
          artist: nextArtist,
          album: nextAlbum,
          lyrics: nextLyrics,
          coverUrl: nextCoverUrl,
          duration: nextDuration,
          fileName: nextFileName,
          format: getFormatFromFileName(nextFileName),
          b2FileId: nextB2FileId,
          updatedAt: new Date().toISOString(),
        };

        tracks[idx] = updated;
        saveTracks(tracks);

        if (updated.source === 'b2') {
          const { creds } = getActiveB2Credentials();
          if (creds) {
            await pushCatalogManifestToB2(creds, tracks).catch(() => {});
            updateB2LastSyncedAt();
          }
        }

        return {
          status: 200,
          body: {
            track: updated,
            tracks,
            b2Status: getPublicB2Status(),
            message: `Đã cập nhật "${updated.title}"${updated.source === 'b2' ? ' và đồng bộ Backblaze B2' : ''}.`,
          },
        };
      });

      res.status(result.status).json(result.body);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Cập nhật bài hát thất bại.',
      });
    }
  });

  app.delete('/api/tracks/:id', requireAdmin, async (req: Request, res: Response) => {
    try {
      const result = await withCatalogLock(async () => {
        const tracks = loadTracks();
        const idx = tracks.findIndex((t) => t.id === req.params.id);
        if (idx === -1) {
          return { status: 404, body: { error: 'Không tìm thấy bài hát.' } };
        }

        const target = tracks[idx];
        if (target.source === 'b2') {
          const { creds } = getActiveB2Credentials();
          if (!creds) {
            return {
              status: 400,
              body: { error: 'Vui lòng cấu hình Backblaze B2 để xóa tệp trên đám mây.' },
            };
          }
          await deleteB2FileAllVersions(creds, {
            fileId: target.b2FileId,
            fileName: target.fileName,
          });
        } else {
          deleteLocalAudioFile(target.fileName);
        }

        deleteLocalCoverFile(target.id);
        deleteCachedB2AudioFile(target.id);
        const remaining = tracks.filter((t) => t.id !== target.id);
        saveTracks(remaining);

        if (target.source === 'b2') {
          const { creds } = getActiveB2Credentials();
          if (creds) {
            await pushCatalogManifestToB2(creds, remaining).catch(() => {});
            updateB2LastSyncedAt();
          }
        }

        return {
          status: 200,
          body: {
            ok: true,
            tracks: remaining,
            b2Status: getPublicB2Status(),
            message: `Đã xóa "${target.title}"${target.source === 'b2' ? ' khỏi Backblaze B2' : ''}.`,
          },
        };
      });

      res.status(result.status).json(result.body);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Xóa bài hát thất bại.',
      });
    }
  });

  app.post('/api/tracks/:id/detect-cover', requireAdmin, async (req: Request, res: Response) => {
    try {
      const result = await withCatalogLock(async () => {
        const tracks = loadTracks();
        const idx = tracks.findIndex((t) => t.id === req.params.id);
        if (idx === -1) {
          return { status: 404, body: { error: 'Không tìm thấy bài hát.' } };
        }
        const track = tracks[idx];
        let foundUrl: string | undefined;

        if (track.source === 'b2') {
          const { creds } = getActiveB2Credentials();
          if (creds) {
            const headRes = await downloadB2FileStream(creds, {
              fileId: track.b2FileId,
              fileName: track.fileName,
              rangeHeader: 'bytes=0-524287',
            }).catch(() => null);
            if (headRes && (headRes.ok || headRes.status === 206)) {
              const headBuf = Buffer.from(await headRes.arrayBuffer());
              const meta = extractAudioMetadata(headBuf, track.fileName);
              if (meta.coverBuffer && meta.coverMime) {
                saveTrackCoverBuffer(track.id, meta.coverBuffer, meta.coverMime);
                foundUrl = `/api/tracks/${track.id}/cover?v=${Date.now()}`;
              }
            }
          }
        } else {
          try {
            const localPath = resolveSafeLocalAudioPath(track.fileName);
            if (fs.existsSync(localPath)) {
              const fd = fs.openSync(localPath, 'r');
              const buf = Buffer.alloc(524288);
              const bytesRead = fs.readSync(fd, buf, 0, 524288, 0);
              fs.closeSync(fd);
              const meta = extractAudioMetadata(buf.subarray(0, bytesRead), track.fileName);
              if (meta.coverBuffer && meta.coverMime) {
                saveTrackCoverBuffer(track.id, meta.coverBuffer, meta.coverMime);
                foundUrl = `/api/tracks/${track.id}/cover?v=${Date.now()}`;
              }
            }
          } catch {
            // Ignore local read error
          }
        }

        if (!foundUrl) {
          foundUrl = await lookupOnlineCoverUrl(track.title, track.artist);
        }

        if (!foundUrl) {
          foundUrl = `/api/tracks/${track.id}/cover?v=${Date.now()}`;
        }

        tracks[idx] = {
          ...track,
          coverUrl: foundUrl,
          updatedAt: new Date().toISOString(),
        };
        saveTracks(tracks);

        if (track.source === 'b2') {
          const { creds } = getActiveB2Credentials();
          if (creds) {
            await pushCatalogManifestToB2(creds, tracks).catch(() => {});
            updateB2LastSyncedAt();
          }
        }

        return {
          status: 200,
          body: {
            coverUrl: foundUrl,
            track: tracks[idx],
            tracks,
            b2Status: getPublicB2Status(),
            message: 'Đã tự động nhận diện ảnh bìa cho bài hát.',
          },
        };
      });

      res.status(result.status).json(result.body);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Tự nhận cover thất bại.',
      });
    }
  });

  // Error handler for multer & unexpected errors
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof multer.MulterError) {
      res.status(400).json({ error: `Lỗi tải tệp: ${err.message}` });
      return;
    }
    console.error('Server error:', err);
    res.status(500).json({ error: 'Lỗi máy chủ nội bộ.' });
  });

  // ---------------- Vite Dev Middleware or Static Production ----------------
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  const httpServer = app.listen(PORT, '0.0.0.0', () => {
    console.log(`TTPod White Music Server running on http://0.0.0.0:${PORT}`);
  });
  attachSyncWebSocketServer(httpServer);
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
