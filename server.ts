import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import { createServer as createViteServer } from 'vite';
import type { Track } from './src/types/music.ts';
import {
  requireAdmin,
  signAdminToken,
  updateAdminPasswordInTxt,
  verifyAdminCredentials,
  verifyAdminToken,
  type AuthenticatedRequest,
} from './server/auth.ts';
import {
  B2HttpError,
  clearB2SessionCache,
  deleteB2FileAllVersions,
  downloadB2FileStream,
  fetchCatalogManifestFromB2,
  formatB2DownloadError,
  isAudioFileName,
  listB2Files,
  parseTrackTitleAndArtist,
  pushCatalogManifestToB2,
  renameB2File,
  resolveBucketInfo,
  uploadFileToB2,
} from './server/b2.ts';
import {
  castToDlnaDevice,
  controlDlnaDevice,
  discoverDlnaDevices,
  getLanIpv4Addresses,
} from './server/dlna.ts';
import {
  deleteCachedB2AudioFile,
  deleteLocalAudioFile,
  deleteLrcFilesFromTnhac,
  getActiveB2Credentials,
  getCachedB2AudioPath,
  getPublicB2Status,
  getStoredB2Config,
  loadLrcFileFromTnhac,
  loadTracks,
  resolveSafeLocalAudioPath,
  saveCachedB2AudioBuffer,
  saveLocalAudioBuffer,
  saveLrcFileInTnhac,
  saveStoredB2Config,
  saveTracks,
  updateB2LastSyncedAt,
} from './server/storage.ts';
import {
  deleteLocalCoverFile,
  detectImageMimeFromBuffer,
  extractAudioMetadata,
  findLocalCoverFile,
  fixMojibakeText,
  lookupOnlineCoverUrl,
  saveTrackCoverBuffer,
} from './server/metadata.ts';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { attachSyncWebSocketServer, getActiveSyncRoomsSummary } from './server/syncRoom.ts';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const ALLOWED_AUDIO_EXTS = new Set(['mp3', 'flac', 'wav', 'ogg', 'm4a', 'aac', 'webm', 'opus']);
const MAX_INLINE_AUDIO_BYTES = 13 * 1024 * 1024; // ~17.3 MB base64 for Gemini inlineData

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 100 * 1024 * 1024 }, // 100 MB
});

let cachedGeminiClient: GoogleGenAI | null = null;
let cachedGeminiKey = '';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) return null;
  if (!cachedGeminiClient || cachedGeminiKey !== apiKey) {
    cachedGeminiKey = apiKey;
    cachedGeminiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedGeminiClient;
}

function normalizeGeminiAudioMime(rawMime?: string, fileName?: string): string {
  const m = (rawMime || '').split(';')[0].trim().toLowerCase();
  if (m === 'audio/mp3' || m === 'audio/mpeg') return 'audio/mpeg';
  if (m === 'audio/wav' || m === 'audio/x-wav' || m === 'audio/wave') return 'audio/wav';
  if (m === 'audio/flac' || m === 'audio/x-flac') return 'audio/flac';
  if (m === 'audio/ogg' || m === 'audio/opus') return 'audio/ogg';
  if (m === 'audio/mp4' || m === 'audio/m4a' || m === 'audio/x-m4a') return 'audio/mp4';
  if (m === 'audio/aac' || m === 'audio/x-aac') return 'audio/aac';
  if (m === 'audio/webm') return 'audio/webm';
  const fallback = fileName ? getMimeType(fileName) : 'audio/mpeg';
  return fallback === 'application/octet-stream' ? 'audio/mpeg' : fallback;
}

function sanitizeAlignedTimestamps(
  rawItems: Array<{ index?: unknown; timeSec?: unknown }>,
  lineCount: number,
  durationSec: number
): number[] {
  const maxDur =
    Number.isFinite(durationSec) && durationSec > 4
      ? Math.max(lineCount * 0.5, durationSec - 0.15)
      : Math.max(lineCount * 4, 600);

  const rawByIdx = new Array<number | null>(lineCount).fill(null);
  for (const item of rawItems) {
    const idx = Number(item?.index);
    const t = Number(item?.timeSec);
    if (
      Number.isInteger(idx) &&
      idx >= 0 &&
      idx < lineCount &&
      Number.isFinite(t) &&
      t >= 0 &&
      t <= maxDur + 2
    ) {
      rawByIdx[idx] = Math.min(maxDur, Math.max(0, Number(t.toFixed(2))));
    }
  }

  // Fill any missing slots by linear interpolation between known neighbors
  const filled = [...rawByIdx];
  for (let i = 0; i < lineCount; i += 1) {
    if (filled[i] !== null) continue;
    let prevIdx = -1;
    for (let p = i - 1; p >= 0; p -= 1) {
      if (filled[p] !== null) {
        prevIdx = p;
        break;
      }
    }
    let nextIdx = -1;
    for (let n = i + 1; n < lineCount; n += 1) {
      if (filled[n] !== null) {
        nextIdx = n;
        break;
      }
    }

    if (prevIdx >= 0 && nextIdx > prevIdx) {
      const prevT = filled[prevIdx] as number;
      const nextT = filled[nextIdx] as number;
      const ratio = (i - prevIdx) / (nextIdx - prevIdx);
      filled[i] = Number((prevT + (nextT - prevT) * ratio).toFixed(2));
    } else if (prevIdx >= 0) {
      const prevT = filled[prevIdx] as number;
      filled[i] = Math.min(maxDur, Number((prevT + (i - prevIdx) * 2.2).toFixed(2)));
    } else if (nextIdx >= 0) {
      const nextT = filled[nextIdx] as number;
      filled[i] = Math.max(0, Number((nextT - (nextIdx - i) * 2.2).toFixed(2)));
    } else {
      filled[i] = Number((2 + i * 2.5).toFixed(2));
    }
  }

  // Enforce strict monotonic ordering while clamping inside duration
  const out = new Array<number>(lineCount);
  for (let i = 0; i < lineCount; i += 1) {
    const base = filled[i] ?? 0;
    const minAllowed = i === 0 ? 0 : out[i - 1] + 0.25;
    out[i] = Math.min(maxDur, Math.max(minAllowed, Number(base.toFixed(2))));
  }
  return out;
}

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

function isAllowedApiOrigin(origin?: string): boolean {
  if (!origin) return false;
  if (
    origin === 'capacitor://localhost' ||
    origin === 'ionic://localhost' ||
    origin === 'http://localhost' ||
    origin === 'https://localhost'
  ) {
    return true;
  }
  try {
    const parsed = new URL(origin);
    const host = parsed.hostname;
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      /^192\.168\.\d{1,3}\.\d{1,3}$/.test(host) ||
      /^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host) ||
      host.endsWith('.run.app')
    ) {
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

function serveLocalFileWithRange(req: Request, res: Response, filePath: string, mimeType: string): void {
  const stat = fs.statSync(filePath);
  const total = stat.size;
  const range = req.headers.range;

  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Content-Type', mimeType);
  res.setHeader('Cache-Control', 'public, max-age=3600');

  if (range) {
    const match = /bytes=(\d*)-(\d*)/.exec(range);
    const start = match?.[1] ? Number(match[1]) : 0;
    const end = match?.[2] ? Math.min(Number(match[2]), total - 1) : total - 1;

    if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= total) {
      res.status(416).setHeader('Content-Range', `bytes */${total}`).end();
      return;
    }

    res.status(206);
    res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
    res.setHeader('Content-Length', String(end - start + 1));
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    fs.createReadStream(filePath, { start, end }).pipe(res);
  } else {
    res.status(200);
    res.setHeader('Content-Length', String(total));
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    fs.createReadStream(filePath).pipe(res);
  }
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));

  // Scoped CORS for Capacitor native APK & LAN peers (never wildcard on authenticated routes)
  app.use('/api', (req: Request, res: Response, next: NextFunction) => {
    const origin = typeof req.headers.origin === 'string' ? req.headers.origin : '';
    if (origin && isAllowedApiOrigin(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, HEAD, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, Range');
      res.setHeader('Access-Control-Expose-Headers', 'Content-Range, Content-Length, Accept-Ranges, Content-Type');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  // Ensure initial demo tracks exist on startup
  loadTracks();

  // ---------------- Public Endpoints ----------------

  app.get('/api/tracks', (_req: Request, res: Response) => {
    const tracks = loadTracks();
    const b2Status = getPublicB2Status();
    res.json({ tracks, b2Status });
  });

  const coverMissUntil = new Map<string, number>();

  app.get('/api/tracks/:id/cover', async (req: Request, res: Response) => {
    try {
      res.setHeader('Access-Control-Allow-Origin', '*');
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

      // Avoid hammering Backblaze B2 on every render for tracks without embedded artwork
      const missExpiry = coverMissUntil.get(track.id) || 0;
      let headBuf: Buffer | null = null;
      const HEADER_PROBE_BYTES = 1572864; // 1.5 MB for high-res embedded artwork
      if (track.source === 'b2') {
        if (Date.now() > missExpiry) {
          const cachedAudio = getCachedB2AudioPath(track.id, track.fileName, track.fileSize);
          if (cachedAudio && fs.existsSync(cachedAudio)) {
            try {
              const fd = fs.openSync(cachedAudio, 'r');
              const buf = Buffer.alloc(HEADER_PROBE_BYTES);
              const bytesRead = fs.readSync(fd, buf, 0, HEADER_PROBE_BYTES, 0);
              fs.closeSync(fd);
              headBuf = buf.subarray(0, bytesRead);
            } catch {
              headBuf = null;
            }
          } else {
            const { creds } = getActiveB2Credentials();
            if (creds) {
              const b2Res = await downloadB2FileStream(creds, {
                fileId: track.b2FileId,
                fileName: track.fileName,
                rangeHeader: `bytes=0-${HEADER_PROBE_BYTES - 1}`,
              }).catch(() => null);
              if (b2Res && (b2Res.ok || b2Res.status === 206)) {
                headBuf = Buffer.from(await b2Res.arrayBuffer());
              } else {
                coverMissUntil.set(track.id, Date.now() + 5 * 60 * 1000);
              }
            }
          }
        }
      } else {
        try {
          const localPath = resolveSafeLocalAudioPath(track.fileName);
          if (fs.existsSync(localPath)) {
            const fd = fs.openSync(localPath, 'r');
            const buf = Buffer.alloc(HEADER_PROBE_BYTES);
            const bytesRead = fs.readSync(fd, buf, 0, HEADER_PROBE_BYTES, 0);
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
          coverMissUntil.delete(track.id);
          saveTrackCoverBuffer(track.id, meta.coverBuffer, meta.coverMime);
          res.setHeader('Content-Type', meta.coverMime);
          res.setHeader('Cache-Control', 'public, max-age=86400');
          res.send(meta.coverBuffer);
          return;
        }
      }

      // Try online artwork lookup & cache locally if no embedded cover was found
      if (Date.now() > missExpiry) {
        const artUrl =
          track.coverUrl && /^https?:\/\//i.test(track.coverUrl)
            ? track.coverUrl
            : await lookupOnlineCoverUrl(track.title, track.artist);
        if (artUrl) {
          const artRes = await fetch(artUrl, { signal: AbortSignal.timeout(4000) }).catch(() => null);
          if (artRes && artRes.ok) {
            const artBuf = Buffer.from(await artRes.arrayBuffer());
            const mime = detectImageMimeFromBuffer(artBuf);
            if (mime) {
              coverMissUntil.delete(track.id);
              saveTrackCoverBuffer(track.id, artBuf, mime);
              res.setHeader('Content-Type', mime);
              res.setHeader('Cache-Control', 'public, max-age=86400');
              res.send(artBuf);
              return;
            }
          }
        }
        coverMissUntil.set(track.id, Date.now() + 10 * 60 * 1000);
      }

      // No artwork available: return 404 so client displays configured default cover
      res.status(404).end();
    } catch {
      res.status(500).end();
    }
  });

  const handleStreamTrack = async (req: Request, res: Response) => {
    try {
      res.setHeader('Access-Control-Allow-Origin', '*');
      const tracks = loadTracks();
      const track = tracks.find((t) => t.id === req.params.id);
      if (!track) {
        res.status(404).json({ error: 'Không tìm thấy bài hát.' });
        return;
      }

      const canonicalMime = getMimeType(track.fileName);

      if (track.source === 'b2') {
        // 1. Check server-side disk cache first for instant Range seeking & B2 cap protection
        const cachedPath = getCachedB2AudioPath(track.id, track.fileName, track.fileSize);
        if (cachedPath) {
          serveLocalFileWithRange(req, res, cachedPath, canonicalMime);
          return;
        }

        const { creds } = getActiveB2Credentials();
        if (!creds) {
          res.status(503).json({
            code: 'b2_unconfigured',
            error: 'Chưa cấu hình Backblaze B2 để phát bài hát này.',
          });
          return;
        }

        const rangeHeader = typeof req.headers.range === 'string' ? req.headers.range : undefined;

        if (req.method === 'HEAD') {
          const headRes = await downloadB2FileStream(creds, {
            fileId: track.b2FileId,
            fileName: track.fileName,
            rangeHeader: 'bytes=0-0',
          });
          if (!headRes.ok && headRes.status !== 206) {
            const errText = await headRes.text().catch(() => '');
            const parsed = formatB2DownloadError(headRes.status, errText);
            res.status(headRes.status).json({ code: parsed.code, error: parsed.message });
            return;
          }
          res.status(200);
          res.setHeader('Content-Type', canonicalMime);
          res.setHeader('Accept-Ranges', 'bytes');
          if (track.fileSize > 0) {
            res.setHeader('Content-Length', String(track.fileSize));
          }
          res.end();
          return;
        }

        const b2Res = await downloadB2FileStream(creds, {
          fileId: track.b2FileId,
          fileName: track.fileName,
          rangeHeader,
        });

        if (!b2Res.ok && b2Res.status !== 206) {
          const errText = await b2Res.text().catch(() => '');
          const parsed = formatB2DownloadError(b2Res.status, errText);
          res.status(b2Res.status).json({
            code: parsed.code,
            error: parsed.message,
          });
          return;
        }

        // Normalize MIME: never forward application/octet-stream or b2/x-auto to browser audio tag
        const rawB2Type = (b2Res.headers.get('content-type') || '').toLowerCase();
        const safeContentType =
          rawB2Type.startsWith('audio/') && rawB2Type !== 'audio/mp3'
            ? rawB2Type
            : rawB2Type === 'audio/mp3'
              ? 'audio/mpeg'
              : canonicalMime;

        const contentLength = b2Res.headers.get('content-length');
        const contentRange = b2Res.headers.get('content-range');
        const acceptRanges = b2Res.headers.get('accept-ranges') || 'bytes';

        res.status(b2Res.status);
        res.setHeader('Content-Type', safeContentType);
        res.setHeader('Accept-Ranges', acceptRanges);
        res.setHeader('Cache-Control', 'private, max-age=3600');
        if (contentLength) res.setHeader('Content-Length', contentLength);
        if (contentRange) res.setHeader('Content-Range', contentRange);

        if (!b2Res.body) {
          res.end();
          return;
        }

        const reader = b2Res.body.getReader();
        let aborted = false;
        req.on('close', () => {
          aborted = true;
          reader.cancel().catch(() => {});
        });

        const numericLen = contentLength ? Number(contentLength) : 0;
        const shouldCacheFull =
          !rangeHeader &&
          b2Res.status === 200 &&
          numericLen > 0 &&
          numericLen <= 35 * 1024 * 1024;
        const cacheChunks: Buffer[] = [];
        let cacheSize = 0;

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            const buf = Buffer.from(value);
            res.write(buf);
            if (shouldCacheFull && cacheSize + buf.length <= 35 * 1024 * 1024) {
              cacheChunks.push(buf);
              cacheSize += buf.length;
            }
          }
        }
        res.end();

        if (shouldCacheFull && !aborted && cacheChunks.length > 0 && cacheSize === numericLen) {
          try {
            saveCachedB2AudioBuffer(track.id, track.fileName, Buffer.concat(cacheChunks));
          } catch {
            // Non-fatal disk cache write failure
          }
        }
        return;
      }

      // Local audio stream with strict path confinement and Range support
      const filePath = resolveSafeLocalAudioPath(track.fileName);
      if (!fs.existsSync(filePath)) {
        res.status(404).json({ error: 'Tệp âm thanh nội bộ không tồn tại.' });
        return;
      }

      serveLocalFileWithRange(req, res, filePath, canonicalMime);
    } catch (err) {
      if (err instanceof B2HttpError) {
        if (!res.headersSent) {
          res.status(err.status >= 400 && err.status < 600 ? err.status : 502).json({
            code: err.code,
            error: err.message,
          });
        }
        return;
      }
      console.error('Stream error:', err instanceof Error ? err.message : err);
      if (!res.headersSent) {
        res.status(500).json({ error: 'Lỗi phát luồng âm thanh.' });
      }
    }
  };

  app.get('/api/tracks/:id/stream', handleStreamTrack);
  app.head('/api/tracks/:id/stream', handleStreamTrack);

  // ---------------- Lyrics Online Lookup & Local tnhac/*.lrc Storage ----------------

  app.get('/api/lyrics/load', (req: Request, res: Response) => {
    const fileName = typeof req.query.fileName === 'string' ? req.query.fileName.trim() : '';
    const title = typeof req.query.title === 'string' ? req.query.title.trim() : '';
    const artist = typeof req.query.artist === 'string' ? req.query.artist.trim() : '';
    const candidates = [
      fileName,
      artist && title ? `${artist} - ${title}` : '',
      title,
    ].filter(Boolean);
    const lyrics = loadLrcFileFromTnhac(candidates);
    if (!lyrics) {
      res.json({ found: false });
      return;
    }
    res.json({ found: true, lyrics });
  });

  app.post('/api/lyrics/save', (req: Request, res: Response) => {
    try {
      const trackId = typeof req.body?.trackId === 'string' ? req.body.trackId.trim() : '';
      const fileName = typeof req.body?.fileName === 'string' ? req.body.fileName.trim() : '';
      const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
      const artist = typeof req.body?.artist === 'string' ? req.body.artist.trim() : '';
      const content = typeof req.body?.content === 'string' ? req.body.content.trim().slice(0, 64000) : '';

      if (!content) {
        res.status(400).json({ error: 'Nội dung lời bài hát trống.' });
        return;
      }

      const targetName =
        fileName || (artist && title ? `${artist} - ${title}` : title || trackId || 'lyrics');
      const saved = saveLrcFileInTnhac(targetName, content);

      if (trackId) {
        const tracks = loadTracks();
        const idx = tracks.findIndex((t) => t.id === trackId);
        if (idx >= 0) {
          tracks[idx] = {
            ...tracks[idx],
            lyrics: content,
            updatedAt: new Date().toISOString(),
          };
          saveTracks(tracks);
        }
      }

      res.json({
        ok: true,
        fileName: saved.fileName,
        path: `tnhac/${saved.fileName}`,
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Không thể lưu tệp .lrc.',
      });
    }
  });

  app.post('/api/lyrics/delete', (req: Request, res: Response) => {
    try {
      const trackId = typeof req.body?.trackId === 'string' ? req.body.trackId.trim() : '';
      const fileName = typeof req.body?.fileName === 'string' ? req.body.fileName.trim() : '';
      const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
      const artist = typeof req.body?.artist === 'string' ? req.body.artist.trim() : '';

      const candidates = [
        fileName,
        artist && title ? `${artist} - ${title}` : '',
        title,
      ].filter(Boolean);
      const deletedFile = deleteLrcFilesFromTnhac(candidates);

      if (trackId) {
        const tracks = loadTracks();
        const idx = tracks.findIndex((t) => t.id === trackId);
        if (idx >= 0 && tracks[idx].lyrics) {
          tracks[idx] = {
            ...tracks[idx],
            lyrics: undefined,
            updatedAt: new Date().toISOString(),
          };
          saveTracks(tracks);
        }
      }

      res.json({ ok: true, deletedFile });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Không thể xóa tệp .lrc.',
      });
    }
  });

  app.get('/api/lyrics/search', async (req: Request, res: Response) => {
    try {
      const rawTitle = typeof req.query.title === 'string' ? req.query.title.trim() : '';
      const rawArtist = typeof req.query.artist === 'string' ? req.query.artist.trim() : '';
      const rawDuration = Number(req.query.duration || 0);
      if (!rawTitle) {
        res.status(400).json({ error: 'Thiếu tên bài hát.' });
        return;
      }

      const headers = { 'User-Agent': 'TNhacPlayer/1.0 (https://github.com)' };
      const cleanTitle = rawTitle.replace(/\([^)]*\)|\[[^\]]*\]/g, ' ').replace(/\s+/g, ' ').trim() || rawTitle;
      const cleanArtist = /^(nhạc trên máy|nghệ sĩ chưa rõ|không rõ|unknown|tnhac|thư mục download)$/i.test(rawArtist)
        ? ''
        : rawArtist.replace(/\([^)]*\)|\[[^\]]*\]/g, ' ').replace(/\s+/g, ' ').trim();

      let best: {
        lyrics: string;
        synced: boolean;
        matchedTitle?: string;
        matchedArtist?: string;
      } | null = null;

      if (cleanArtist) {
        const getUrl = new URL('https://lrclib.net/api/get');
        getUrl.searchParams.set('track_name', cleanTitle);
        getUrl.searchParams.set('artist_name', cleanArtist);
        if (Number.isFinite(rawDuration) && rawDuration > 5) {
          getUrl.searchParams.set('duration', String(Math.round(rawDuration)));
        }
        const getRes = await fetch(getUrl.toString(), {
          headers,
          signal: AbortSignal.timeout(5500),
        }).catch(() => null);
        if (getRes?.ok) {
          const item = (await getRes.json()) as {
            syncedLyrics?: string;
            plainLyrics?: string;
            trackName?: string;
            artistName?: string;
          };
          if (item.syncedLyrics?.trim()) {
            best = {
              lyrics: item.syncedLyrics.trim(),
              synced: true,
              matchedTitle: item.trackName,
              matchedArtist: item.artistName,
            };
          } else if (item.plainLyrics?.trim()) {
            best = {
              lyrics: item.plainLyrics.trim(),
              synced: false,
              matchedTitle: item.trackName,
              matchedArtist: item.artistName,
            };
          }
        }
      }

      if (!best || !best.synced) {
        const searchQueries = [
          cleanArtist ? `${cleanArtist} ${cleanTitle}` : cleanTitle,
          cleanTitle,
        ];
        for (const q of searchQueries) {
          const sUrl = new URL('https://lrclib.net/api/search');
          sUrl.searchParams.set('q', q);
          const sRes = await fetch(sUrl.toString(), {
            headers,
            signal: AbortSignal.timeout(5500),
          }).catch(() => null);
          if (!sRes?.ok) continue;
          const items = (await sRes.json()) as Array<{
            syncedLyrics?: string;
            plainLyrics?: string;
            trackName?: string;
            artistName?: string;
            duration?: number;
          }>;
          if (!Array.isArray(items) || items.length === 0) continue;

          const withSynced = items.filter((it) => Boolean(it.syncedLyrics?.trim()));
          if (withSynced.length > 0) {
            const pick =
              rawDuration > 5
                ? [...withSynced].sort(
                    (a, b) =>
                      Math.abs((a.duration || rawDuration) - rawDuration) -
                      Math.abs((b.duration || rawDuration) - rawDuration)
                  )[0]
                : withSynced[0];
            best = {
              lyrics: pick.syncedLyrics!.trim(),
              synced: true,
              matchedTitle: pick.trackName,
              matchedArtist: pick.artistName,
            };
            break;
          }

          if (!best) {
            const withPlain = items.find((it) => Boolean(it.plainLyrics?.trim()));
            if (withPlain) {
              best = {
                lyrics: withPlain.plainLyrics!.trim(),
                synced: false,
                matchedTitle: withPlain.trackName,
                matchedArtist: withPlain.artistName,
              };
            }
          }
        }
      }

      if (!best) {
        res.json({ found: false });
        return;
      }

      res.json({ found: true, ...best });
    } catch (err) {
      res.status(502).json({
        found: false,
        error: err instanceof Error ? err.message : 'Tìm lời bài hát trực tuyến thất bại.',
      });
    }
  });

  const alignAudioUpload = upload.single('audio');

  app.post('/api/lyrics/align', (req: Request, res: Response) => {
    alignAudioUpload(req, res, async (uploadErr: unknown) => {
      if (uploadErr) {
        res.status(400).json({
          error:
            uploadErr instanceof Error
              ? uploadErr.message
              : 'Dữ liệu âm thanh tải lên không hợp lệ.',
        });
        return;
      }

      try {
        const ai = getGeminiClient();
        if (!ai) {
          res.status(503).json({
            error: 'Chưa cấu hình GEMINI_API_KEY để sử dụng AI bắt nhịp lời bài hát.',
          });
          return;
        }

        const body = (req.body || {}) as Record<string, unknown>;
        let lines: string[] = [];
        if (Array.isArray(body.lines)) {
          lines = body.lines
            .map((line) => (typeof line === 'string' ? line.trim() : ''))
            .filter(Boolean);
        } else if (typeof body.lines === 'string') {
          const rawLines = body.lines.trim();
          if (rawLines.startsWith('[')) {
            try {
              const parsed = JSON.parse(rawLines) as unknown;
              if (Array.isArray(parsed)) {
                lines = parsed
                  .map((line) => (typeof line === 'string' ? line.trim() : ''))
                  .filter(Boolean);
              }
            } catch {
              lines = rawLines
                .split(/\r?\n/)
                .map((s) => s.trim())
                .filter(Boolean);
            }
          } else {
            lines = rawLines
              .split(/\r?\n/)
              .map((s) => s.trim())
              .filter(Boolean);
          }
        }

        lines = lines.slice(0, 250);
        if (lines.length === 0) {
          res.status(400).json({ error: 'Cần ít nhất 1 dòng lời để bắt nhịp.' });
          return;
        }

        const trackId = typeof body.trackId === 'string' ? body.trackId.trim() : '';
        let title = typeof body.title === 'string' ? body.title.trim() : '';
        let artist = typeof body.artist === 'string' ? body.artist.trim() : '';
        let durationSec = Number(body.duration || 0);

        let audioBuffer: Buffer | null = null;
        let audioMime = 'audio/mpeg';

        if (req.file?.buffer) {
          if (req.file.size === 0 || req.file.size > MAX_INLINE_AUDIO_BYTES) {
            res.status(413).json({
              error: 'Tệp âm thanh vượt quá dung lượng tối đa để gửi AI căn nhịp.',
            });
            return;
          }
          audioBuffer = req.file.buffer;
          audioMime = normalizeGeminiAudioMime(req.file.mimetype, req.file.originalname);
        } else if (trackId) {
          const tracks = loadTracks();
          const track = tracks.find((t) => t.id === trackId);
          if (!track || track.source === 'offline') {
            res.json({ needsAudioUpload: true });
            return;
          }
          if (!title) title = track.title;
          if (!artist) artist = track.artist;
          if (!Number.isFinite(durationSec) || durationSec <= 0) {
            durationSec = track.duration || 0;
          }

          if (track.fileSize && track.fileSize > MAX_INLINE_AUDIO_BYTES) {
            res.json({ needsAudioUpload: true });
            return;
          }

          audioMime = normalizeGeminiAudioMime(undefined, track.fileName);

          if (track.source === 'b2') {
            const cachedPath = getCachedB2AudioPath(track.id, track.fileName, track.fileSize);
            if (cachedPath && fs.existsSync(cachedPath)) {
              const stat = fs.statSync(cachedPath);
              if (stat.size > MAX_INLINE_AUDIO_BYTES) {
                res.json({ needsAudioUpload: true });
                return;
              }
              audioBuffer = fs.readFileSync(cachedPath);
            } else {
              const { creds } = getActiveB2Credentials();
              if (!creds) {
                res.status(503).json({
                  error: 'Chưa cấu hình Backblaze B2 để đọc âm thanh bắt nhịp.',
                });
                return;
              }
              const b2Res = await downloadB2FileStream(creds, {
                fileId: track.b2FileId,
                fileName: track.fileName,
              });
              if (!b2Res.ok) {
                const errText = await b2Res.text().catch(() => '');
                const parsed = formatB2DownloadError(b2Res.status, errText);
                res.status(b2Res.status >= 400 && b2Res.status < 600 ? b2Res.status : 502).json({
                  error: parsed.message,
                });
                return;
              }
              const lenHeader = Number(b2Res.headers.get('content-length') || 0);
              if (lenHeader > MAX_INLINE_AUDIO_BYTES) {
                await b2Res.body?.cancel().catch(() => {});
                res.json({ needsAudioUpload: true });
                return;
              }
              if (b2Res.body) {
                const reader = b2Res.body.getReader();
                const chunks: Buffer[] = [];
                let totalBytes = 0;
                let overflowed = false;
                while (true) {
                  const { done, value } = await reader.read();
                  if (done) break;
                  if (value) {
                    const chunk = Buffer.from(value);
                    totalBytes += chunk.length;
                    if (totalBytes > MAX_INLINE_AUDIO_BYTES) {
                      overflowed = true;
                      await reader.cancel().catch(() => {});
                      break;
                    }
                    chunks.push(chunk);
                  }
                }
                if (overflowed) {
                  res.json({ needsAudioUpload: true });
                  return;
                }
                audioBuffer = Buffer.concat(chunks);
                if (audioBuffer.length > 0 && audioBuffer.length <= MAX_INLINE_AUDIO_BYTES) {
                  try {
                    saveCachedB2AudioBuffer(track.id, track.fileName, audioBuffer);
                  } catch {
                    // non-fatal disk cache write failure
                  }
                }
              }
            }
          } else {
            const localPath = resolveSafeLocalAudioPath(track.fileName);
            if (!fs.existsSync(localPath)) {
              res.status(404).json({ error: 'Không tìm thấy tệp âm thanh trên máy chủ.' });
              return;
            }
            const stat = fs.statSync(localPath);
            if (stat.size > MAX_INLINE_AUDIO_BYTES) {
              res.json({ needsAudioUpload: true });
              return;
            }
            audioBuffer = fs.readFileSync(localPath);
          }
        }

        if (!audioBuffer || audioBuffer.length === 0) {
          res.json({ needsAudioUpload: true });
          return;
        }

        const numberedLyrics = lines.map((line, idx) => `${idx}: ${line}`).join('\n');
        const metadataHint = [
          title ? `Bài hát: ${title}` : '',
          artist ? `Ca sĩ: ${artist}` : '',
          Number.isFinite(durationSec) && durationSec > 1
            ? `Tổng thời lượng chính xác của file âm thanh: ${durationSec.toFixed(2)} giây`
            : '',
        ]
          .filter(Boolean)
          .join('\n');

        const promptText = [
          'Hãy nghe thật kỹ toàn bộ file âm thanh đính kèm và căn chuẩn mốc thời gian (timeSec tính bằng giây, 2 chữ số thập phân) khi ca sĩ BẮT ĐẦU hát từng câu trong danh sách lời bài hát dưới đây.',
          metadataHint,
          'QUY TẮC BẮT BUỘC:',
          '1. Tuyệt đối KHÔNG gắn mốc thời gian vào phần nhạc dạo đầu (intro), khoảng lặng hay đoạn giang tấu/solo nhạc cụ chưa có giọng hát.',
          '2. Chỉ định timeSec là đúng giây đầu tiên mà giọng hát cất lên chữ đầu tiên của mỗi câu tương ứng.',
          '3. Nếu giữa 2 câu có đoạn nhạc dạo giữa bài (interlude), mốc câu sau phải nhảy đúng sang lúc ca sĩ hát lại.',
          '4. Trả về đầy đủ tất cả các index từ 0 đến ' + (lines.length - 1) + ' theo thứ tự tăng dần.',
          '',
          'DANH SÁCH LỜI BÀI HÁT:',
          numberedLyrics,
        ]
          .filter(Boolean)
          .join('\n');

        const aiResponse = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType: audioMime,
                  data: audioBuffer.toString('base64'),
                },
              },
              { text: promptText },
            ],
          },
          config: {
            systemInstruction:
              'Bạn là chuyên gia căn nhịp LRC (audio-to-lyric forced alignment). Hãy nghe trực tiếp giọng hát trong bản nhạc và xác định chính xác từng giây bắt đầu mỗi câu hát, bỏ qua hoàn toàn nhạc dạo và nhạc nền không lời.',
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                vocalStartSec: {
                  type: Type.NUMBER,
                  description: 'Giây đầu tiên giọng hát cất lên câu 0 sau phần nhạc dạo.',
                },
                timestamps: {
                  type: Type.ARRAY,
                  description: 'Danh sách mốc thời gian bắt đầu hát cho từng dòng lời.',
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      index: {
                        type: Type.INTEGER,
                        description: 'Chỉ số dòng lời (bắt đầu từ 0).',
                      },
                      timeSec: {
                        type: Type.NUMBER,
                        description: 'Thời điểm bắt đầu hát câu này tính bằng giây (vd: 18.45).',
                      },
                    },
                    required: ['index', 'timeSec'],
                  },
                },
              },
              required: ['timestamps'],
            },
          },
        });

        const rawJson = (aiResponse.text ?? '').trim();
        if (!rawJson) {
          res.status(502).json({ error: 'AI không trả về dữ liệu căn nhịp hợp lệ.' });
          return;
        }

        const parsed = JSON.parse(rawJson) as {
          vocalStartSec?: unknown;
          timestamps?: Array<{ index?: unknown; timeSec?: unknown }>;
        };
        if (!Array.isArray(parsed.timestamps) || parsed.timestamps.length === 0) {
          res.status(502).json({ error: 'AI chưa xác định được mốc giọng hát cho bài này.' });
          return;
        }

        const timestamps = sanitizeAlignedTimestamps(parsed.timestamps, lines.length, durationSec);
        res.json({
          ok: true,
          vocalStartSec:
            Number.isFinite(Number(parsed.vocalStartSec)) && Number(parsed.vocalStartSec) >= 0
              ? Number(Number(parsed.vocalStartSec).toFixed(2))
              : timestamps[0],
          timestamps,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Lỗi AI bắt nhịp lời bài hát.';
        const statusCandidate =
          typeof (err as { status?: unknown })?.status === 'number'
            ? (err as { status: number }).status
            : 502;
        const safeStatus =
          statusCandidate >= 400 && statusCandidate < 600 ? statusCandidate : 502;
        res.status(safeStatus).json({ error: msg });
      }
    });
  });

  // ---------------- DLNA / UPnP & Sync Discovery Routes ----------------

  app.get('/api/sync/info', (_req: Request, res: Response) => {
    const ips = getLanIpv4Addresses();
    const lanUrls = ips.map((ip) => `http://${ip}:${PORT}`);
    res.json({
      port: PORT,
      lanIps: ips,
      lanUrls,
      defaultLanUrl: lanUrls[0] || null,
      activeRooms: getActiveSyncRoomsSummary(),
    });
  });

  app.get('/api/dlna/info', (_req: Request, res: Response) => {
    const ips = getLanIpv4Addresses();
    const lanUrls = ips.map((ip) => `http://${ip}:${PORT}`);
    res.json({
      lanIps: ips,
      lanUrls,
      defaultLanUrl: lanUrls[0] || null,
    });
  });

  app.get('/api/dlna/devices', async (_req: Request, res: Response) => {
    try {
      const devices = await discoverDlnaDevices(2800);
      res.json({ devices });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Không thể tìm thiết bị DLNA/UPnP.',
      });
    }
  });

  app.post('/api/dlna/cast', async (req: Request, res: Response) => {
    try {
      const controlUrl = typeof req.body?.controlUrl === 'string' ? req.body.controlUrl.trim() : '';
      const trackId = typeof req.body?.trackId === 'string' ? req.body.trackId.trim() : '';
      let streamUrl = typeof req.body?.streamUrl === 'string' ? req.body.streamUrl.trim() : '';
      let title = typeof req.body?.title === 'string' ? req.body.title.trim() : 'TNhac Audio';
      let artist = typeof req.body?.artist === 'string' ? req.body.artist.trim() : 'TNhac';
      let album = typeof req.body?.album === 'string' ? req.body.album.trim() : undefined;
      let coverUrl = typeof req.body?.coverUrl === 'string' ? req.body.coverUrl.trim() : undefined;
      let mimeType = typeof req.body?.mimeType === 'string' ? req.body.mimeType.trim() : 'audio/mpeg';

      if (!controlUrl) {
        res.status(400).json({ error: 'Thiếu địa chỉ điều khiển thiết bị DLNA.' });
        return;
      }

      if (trackId) {
        const tracks = loadTracks();
        const found = tracks.find((t) => t.id === trackId);
        if (found) {
          title = found.title || title;
          artist = found.artist || artist;
          album = found.album || album;
          mimeType = getMimeType(found.fileName);
          if (!streamUrl) {
            const lanIps = getLanIpv4Addresses();
            const hostHeader = req.get('host');
            const base =
              lanIps.length > 0
                ? `http://${lanIps[0]}:${PORT}`
                : hostHeader
                  ? `${req.protocol}://${hostHeader}`
                  : `http://127.0.0.1:${PORT}`;
            streamUrl = `${base}/api/tracks/${encodeURIComponent(found.id)}/stream`;
            if (!coverUrl) {
              coverUrl = found.coverUrl?.startsWith('http')
                ? found.coverUrl
                : `${base}/api/tracks/${encodeURIComponent(found.id)}/cover`;
            }
          }
        }
      }

      if (!streamUrl || !/^https?:\/\//i.test(streamUrl)) {
        res.status(400).json({ error: 'Không có liên kết luồng âm thanh hợp lệ để phát qua DLNA.' });
        return;
      }

      await castToDlnaDevice({
        controlUrl,
        streamUrl,
        title,
        artist,
        album,
        coverUrl,
        mimeType,
      });

      res.json({ ok: true, message: `Đang phát "${title}" tới thiết bị DLNA.` });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Phát DLNA thất bại.',
      });
    }
  });

  app.post('/api/dlna/control', async (req: Request, res: Response) => {
    try {
      const controlUrl = typeof req.body?.controlUrl === 'string' ? req.body.controlUrl.trim() : '';
      const renderingControlUrl =
        typeof req.body?.renderingControlUrl === 'string' ? req.body.renderingControlUrl.trim() : undefined;
      const action = req.body?.action as 'pause' | 'resume' | 'stop' | 'seek' | 'volume';
      const seekSec = typeof req.body?.seekSec === 'number' ? req.body.seekSec : undefined;
      const volume = typeof req.body?.volume === 'number' ? req.body.volume : undefined;

      if (!controlUrl || !['pause', 'resume', 'stop', 'seek', 'volume'].includes(action)) {
        res.status(400).json({ error: 'Thông số điều khiển DLNA không hợp lệ.' });
        return;
      }

      await controlDlnaDevice({
        controlUrl,
        renderingControlUrl,
        action,
        seekSec,
        volume,
      });

      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Điều khiển DLNA thất bại.',
      });
    }
  });

  // ---------------- Admin Auth Endpoints ----------------

  app.post('/api/admin/login', (req: Request, res: Response) => {
    const username = typeof req.body?.username === 'string' ? req.body.username : 'admin';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!password) {
      res.status(400).json({ error: 'Vui lòng nhập mật khẩu quản trị.' });
      return;
    }

    if (!verifyAdminCredentials(username, password)) {
      res.status(401).json({ error: 'Tên đăng nhập hoặc mật khẩu không chính xác.' });
      return;
    }

    const session = signAdminToken(username.trim() || 'admin');
    res.json({
      token: session.token,
      expiresAt: session.expiresAt,
      username: username.trim() || 'admin',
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
    if (newPassword.length < 6) {
      res.status(400).json({ error: 'Mật khẩu mới phải có ít nhất 6 ký tự.' });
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
      const keyId =
        typeof req.body?.keyId === 'string' && req.body.keyId.trim()
          ? req.body.keyId.trim()
          : existing?.keyId || process.env.B2_KEY_ID?.trim() || '';
      const applicationKey =
        typeof req.body?.applicationKey === 'string' && req.body.applicationKey.trim()
          ? req.body.applicationKey.trim()
          : existing?.applicationKey || process.env.B2_APPLICATION_KEY?.trim() || '';
      const bucketName =
        typeof req.body?.bucketName === 'string'
          ? req.body.bucketName.trim()
          : existing?.bucketName || process.env.B2_BUCKET_NAME?.trim() || '';
      const bucketId =
        typeof req.body?.bucketId === 'string'
          ? req.body.bucketId.trim()
          : existing?.bucketId || process.env.B2_BUCKET_ID?.trim() || '';

      if (!keyId || !applicationKey) {
        res.status(400).json({ error: 'Vui lòng nhập đầy đủ Key ID và Application Key của Backblaze B2.' });
        return;
      }

      clearB2SessionCache();
      coverMissUntil.clear();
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
      res.json({
        ok: true,
        bucketId: resolved.bucketId,
        bucketName: resolved.bucketName,
        message: `Kết nối ổn định tới Backblaze B2 (${resolved.bucketName}).`,
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Kiểm tra kết nối Backblaze B2 thất bại.',
      });
    }
  });

  app.post('/api/admin/b2-sync', requireAdmin, async (_req: Request, res: Response) => {
    try {
      const { creds } = getActiveB2Credentials();
      if (!creds) {
        res.status(400).json({ error: 'Vui lòng cấu hình Backblaze B2 trước khi đồng bộ.' });
        return;
      }

      coverMissUntil.clear();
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
          existingB2ByFileName.set(item.fileName, item);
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
        const infoTitle = file.fileInfo?.title ? fixMojibakeText(decodeURIComponent(file.fileInfo.title)) : '';
        const infoArtist = file.fileInfo?.artist ? fixMojibakeText(decodeURIComponent(file.fileInfo.artist)) : '';
        const infoAlbum = file.fileInfo?.album ? fixMojibakeText(decodeURIComponent(file.fileInfo.album)) : '';
        const now = new Date().toISOString();

        if (existing) {
          updatedCount += 1;
          syncedB2Tracks.push({
            ...existing,
            title: fixMojibakeText(existing.title) || existing.title,
            artist: fixMojibakeText(existing.artist) || existing.artist,
            album: fixMojibakeText(existing.album) || existing.album,
            b2FileId: file.fileId,
            b2BucketId: bucketId,
            b2BucketName: bucketName,
            fileSize: file.contentLength,
            format: getFormatFromFileName(file.fileName),
            updatedAt: now,
          });
        } else {
          addedCount += 1;
          const newId = `b2-${crypto.randomUUID().slice(0, 8)}`;
          const title = infoTitle || parsed.title;
          const artist = infoArtist || parsed.artist;
          let autoCoverUrl: string | undefined;

          // 1. Check matching image file in same B2 folder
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
                autoCoverUrl = `/api/tracks/${newId}/cover`;
              }
            }
          }

          // 2. Check embedded ID3v2/FLAC cover in first 512 KB of audio file
          let extractedTitle = title;
          let extractedArtist = artist;
          let extractedAlbum = infoAlbum || 'Backblaze B2';
          let extractedLyrics: string | undefined;
          let sampleRate: number | undefined;
          let bitDepth: number | undefined;
          let bitrateKbps: number | undefined;
          let isLossless: boolean | undefined;
          let parsedDuration = 0;

          const headRes = await downloadB2FileStream(creds, {
            fileId: file.fileId,
            fileName: file.fileName,
            rangeHeader: 'bytes=0-524287',
          }).catch(() => null);
          if (headRes && (headRes.ok || headRes.status === 206)) {
            const headBuf = Buffer.from(await headRes.arrayBuffer());
            const meta = extractAudioMetadata(headBuf, file.fileName, file.contentLength);
            if (meta.title && !infoTitle) extractedTitle = meta.title;
            if (meta.artist && !infoArtist) extractedArtist = meta.artist;
            if (meta.album && !infoAlbum) extractedAlbum = meta.album;
            if (meta.lyrics) extractedLyrics = meta.lyrics;
            sampleRate = meta.sampleRate;
            bitDepth = meta.bitDepth;
            bitrateKbps = meta.bitrateKbps;
            isLossless = meta.isLossless;
            if (meta.durationSec && meta.durationSec > 0) parsedDuration = meta.durationSec;
            if (!autoCoverUrl && meta.coverBuffer && meta.coverMime) {
              saveTrackCoverBuffer(newId, meta.coverBuffer, meta.coverMime);
              autoCoverUrl = `/api/tracks/${newId}/cover`;
            }
          }

          // 3. Fallback online iTunes artwork lookup
          if (!autoCoverUrl) {
            autoCoverUrl = await lookupOnlineCoverUrl(extractedTitle, extractedArtist);
          }

          syncedB2Tracks.push({
            id: newId,
            title: extractedTitle,
            artist: extractedArtist,
            album: extractedAlbum,
            duration: parsedDuration,
            format: getFormatFromFileName(file.fileName),
            fileName: file.fileName,
            fileSize: file.contentLength,
            bitrateKbps,
            sampleRate,
            bitDepth,
            isLossless,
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

      const merged = [...syncedB2Tracks, ...localTracks];
      saveTracks(merged);
      await pushCatalogManifestToB2(creds, merged).catch(() => {});
      updateB2LastSyncedAt();

      res.json({
        ok: true,
        tracks: merged,
        b2Status: getPublicB2Status(),
        summary: {
          b2Count: syncedB2Tracks.length,
          addedCount,
          updatedCount,
        },
        message: `Đã đồng bộ ${syncedB2Tracks.length} bài hát từ Backblaze B2 (${bucketName}).`,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Đồng bộ Backblaze B2 thất bại.',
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

      const originalName = fixMojibakeText(Buffer.from(file.originalname, 'latin1').toString('utf8')) || file.originalname;
      const ext = originalName.split('.').pop()?.toLowerCase() || '';
      if (!ALLOWED_AUDIO_EXTS.has(ext)) {
        res.status(400).json({
          error: 'Định dạng không hỗ trợ. Vui lòng chọn MP3, FLAC, WAV, OGG, M4A hoặc AAC.',
        });
        return;
      }

      const durationInput = Number(req.body?.duration) > 0 ? Number(req.body.duration) : 0;
      const parsed = parseTrackTitleAndArtist(originalName);
      const embeddedMeta = extractAudioMetadata(file.buffer, originalName, file.size, durationInput);

      const rawTitleInput = typeof req.body?.title === 'string' ? fixMojibakeText(req.body.title) : '';
      const rawArtistInput = typeof req.body?.artist === 'string' ? fixMojibakeText(req.body.artist) : '';
      const rawAlbumInput = typeof req.body?.album === 'string' ? fixMojibakeText(req.body.album) : '';

      const title = fixMojibakeText(rawTitleInput || embeddedMeta.title || parsed.title).slice(0, 160);
      const artist = fixMojibakeText(rawArtistInput || embeddedMeta.artist || parsed.artist).slice(0, 120);
      const album = fixMojibakeText(rawAlbumInput || embeddedMeta.album || 'Bộ sưu tập cá nhân').slice(0, 120);
      const lyrics =
        typeof req.body?.lyrics === 'string' && req.body.lyrics.trim()
          ? req.body.lyrics.trim().slice(0, 12000)
          : embeddedMeta.lyrics?.slice(0, 12000);
      let coverUrl = sanitizeCoverUrl(req.body?.coverUrl);
      const duration = durationInput > 0 ? durationInput : embeddedMeta.durationSec || 0;
      const targetStorage = req.body?.target === 'local' ? 'local' : 'auto';

      const { creds } = getActiveB2Credentials();
      const now = new Date().toISOString();
      const tracks = loadTracks();

      let newTrack: Track;

      if (creds && targetStorage !== 'local') {
        const trackId = `b2-${crypto.randomUUID().slice(0, 8)}`;
        if (!coverUrl && embeddedMeta.coverBuffer && embeddedMeta.coverMime) {
          saveTrackCoverBuffer(trackId, embeddedMeta.coverBuffer, embeddedMeta.coverMime);
          coverUrl = `/api/tracks/${trackId}/cover`;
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

        newTrack = {
          id: trackId,
          title,
          artist,
          album,
          duration,
          format: getFormatFromFileName(cleanObjectName),
          fileName: b2Entry.fileName,
          fileSize: b2Entry.contentLength || file.size,
          bitrateKbps: embeddedMeta.bitrateKbps,
          sampleRate: embeddedMeta.sampleRate,
          bitDepth: embeddedMeta.bitDepth,
          isLossless: embeddedMeta.isLossless,
          source: 'b2',
          b2FileId: b2Entry.fileId,
          b2BucketId: bucketId,
          b2BucketName: bucketName,
          coverUrl,
          lyrics,
          createdAt: now,
          updatedAt: now,
        };

        const updatedTracks = [newTrack, ...tracks];
        saveTracks(updatedTracks);
        await pushCatalogManifestToB2(creds, updatedTracks).catch(() => {});
        updateB2LastSyncedAt();

        res.status(201).json({
          track: newTrack,
          tracks: updatedTracks,
          message: `Đã tải "${title}" lên Backblaze B2 thành công.`,
        });
        return;
      }

      // Local fallback when Backblaze B2 is not configured yet
      const trackId = `local-${crypto.randomUUID().slice(0, 8)}`;
      if (!coverUrl && embeddedMeta.coverBuffer && embeddedMeta.coverMime) {
        saveTrackCoverBuffer(trackId, embeddedMeta.coverBuffer, embeddedMeta.coverMime);
        coverUrl = `/api/tracks/${trackId}/cover`;
      } else if (!coverUrl) {
        coverUrl = await lookupOnlineCoverUrl(title, artist);
      }

      const savedFileName = saveLocalAudioBuffer(originalName, file.buffer);
      newTrack = {
        id: trackId,
        title,
        artist,
        album,
        duration,
        format: getFormatFromFileName(savedFileName),
        fileName: savedFileName,
        fileSize: file.size,
        bitrateKbps: embeddedMeta.bitrateKbps,
        sampleRate: embeddedMeta.sampleRate,
        bitDepth: embeddedMeta.bitDepth,
        isLossless: embeddedMeta.isLossless,
        source: 'local',
        coverUrl,
        lyrics,
        createdAt: now,
        updatedAt: now,
      };

      const updatedTracks = [newTrack, ...tracks];
      saveTracks(updatedTracks);

      res.status(201).json({
        track: newTrack,
        tracks: updatedTracks,
        message: creds
          ? `Đã lưu "${title}" vào kho nội bộ.`
          : `Đã lưu "${title}" vào kho nội bộ (chưa kết nối Backblaze B2).`,
      });
    } catch (err) {
      console.error('Upload error:', err);
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Tải nhạc lên thất bại.',
      });
    }
  });

  app.post('/api/tracks/:id/push-b2', requireAdmin, async (req: Request, res: Response) => {
    try {
      const { creds } = getActiveB2Credentials();
      if (!creds) {
        res.status(400).json({ error: 'Chưa cấu hình Backblaze B2.' });
        return;
      }

      const tracks = loadTracks();
      const idx = tracks.findIndex((t) => t.id === req.params.id);
      if (idx === -1) {
        res.status(404).json({ error: 'Không tìm thấy bài hát.' });
        return;
      }

      const track = tracks[idx];
      if (track.source === 'b2') {
        res.json({ track, tracks, message: 'Bài hát đã được đồng bộ trên Backblaze B2.' });
        return;
      }

      const localPath = resolveSafeLocalAudioPath(track.fileName);
      if (!fs.existsSync(localPath)) {
        res.status(404).json({ error: 'Không tìm thấy tệp nội bộ để đẩy lên Backblaze B2.' });
        return;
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

      res.json({
        track: updatedTrack,
        tracks,
        message: `Đã đẩy "${track.title}" lên Backblaze B2.`,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Đẩy bài hát lên Backblaze B2 thất bại.',
      });
    }
  });

  app.patch('/api/tracks/:id', requireAdmin, async (req: Request, res: Response) => {
    try {
      const tracks = loadTracks();
      const idx = tracks.findIndex((t) => t.id === req.params.id);
      if (idx === -1) {
        res.status(404).json({ error: 'Không tìm thấy bài hát.' });
        return;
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
        typeof req.body?.lyrics === 'string' ? req.body.lyrics.trim().slice(0, 12000) : current.lyrics;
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
          res.status(400).json({ error: 'Cần kết nối Backblaze B2 để đổi tên tệp trên đám mây.' });
          return;
        }
        const targetFileName = sanitizeB2FileName(req.body.fileName);
        const copied = await renameB2File(creds, {
          sourceFileId: current.b2FileId,
          oldFileName: current.fileName,
          newFileName: targetFileName,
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

      res.json({
        track: updated,
        tracks,
        message: `Đã cập nhật "${updated.title}"${updated.source === 'b2' ? ' và đồng bộ Backblaze B2' : ''}.`,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Cập nhật bài hát thất bại.',
      });
    }
  });

  app.delete('/api/tracks/:id', requireAdmin, async (req: Request, res: Response) => {
    try {
      const tracks = loadTracks();
      const idx = tracks.findIndex((t) => t.id === req.params.id);
      if (idx === -1) {
        res.status(404).json({ error: 'Không tìm thấy bài hát.' });
        return;
      }

      const target = tracks[idx];
      if (target.source === 'b2') {
        const { creds } = getActiveB2Credentials();
        if (!creds) {
          res.status(400).json({ error: 'Vui lòng cấu hình Backblaze B2 để xóa tệp trên đám mây.' });
          return;
        }
        await deleteB2FileAllVersions(creds, {
          fileId: target.b2FileId,
          fileName: target.fileName,
        });
        deleteCachedB2AudioFile(target.id, target.fileName);
      } else {
        deleteLocalAudioFile(target.fileName);
      }

      deleteLocalCoverFile(target.id);
      const remaining = tracks.filter((t) => t.id !== target.id);
      saveTracks(remaining);

      if (target.source === 'b2') {
        const { creds } = getActiveB2Credentials();
        if (creds) {
          await pushCatalogManifestToB2(creds, remaining).catch(() => {});
          updateB2LastSyncedAt();
        }
      }

      res.json({
        ok: true,
        tracks: remaining,
        message: `Đã xóa "${target.title}"${target.source === 'b2' ? ' khỏi Backblaze B2' : ''}.`,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Xóa bài hát thất bại.',
      });
    }
  });

  app.post('/api/tracks/:id/detect-cover', requireAdmin, async (req: Request, res: Response) => {
    try {
      const tracks = loadTracks();
      const idx = tracks.findIndex((t) => t.id === req.params.id);
      if (idx === -1) {
        res.status(404).json({ error: 'Không tìm thấy bài hát.' });
        return;
      }
      const track = tracks[idx];
      let foundUrl: string | undefined;

      // 1. Check embedded cover in audio header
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
              foundUrl = `/api/tracks/${track.id}/cover`;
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
              foundUrl = `/api/tracks/${track.id}/cover`;
            }
          }
        } catch {
          // Ignore local read error
        }
      }

      // 2. Fallback online iTunes lookup
      if (!foundUrl) {
        foundUrl = await lookupOnlineCoverUrl(track.title, track.artist);
      }

      if (!foundUrl) {
        foundUrl = `/api/tracks/${track.id}/cover`;
      }

      tracks[idx] = {
        ...track,
        coverUrl: foundUrl,
        updatedAt: new Date().toISOString(),
      };
      saveTracks(tracks);

      res.json({
        coverUrl: foundUrl,
        track: tracks[idx],
        tracks,
        message: 'Đã tự động nhận diện ảnh bìa cho bài hát.',
      });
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

  const httpServer = http.createServer(app);
  attachSyncWebSocketServer(httpServer, PORT);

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

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`TNhac Music Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
