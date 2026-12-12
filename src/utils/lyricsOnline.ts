import type { Track } from '../types/music';
import { getServerBaseUrl, isCapacitorNative, resolveApiUrl } from './api';
import {
  deleteNativeLrcFile,
  readNativeLrcFile,
  saveNativeLrcFile,
  updateOfflineTrackLyricsInIdb,
} from './offlineScanner';

const GENERIC_ARTISTS_REGEX =
  /^(nhạc trên máy|nghệ sĩ chưa rõ|nghệ sĩ chưa xác định|không rõ|unknown|unknown artist|various artists|tnhac|thư mục download|thư mục nhạc|thiết bị android|bộ nhớ điện thoại)$/i;

export interface OnlineLyricsSearchResult {
  lyrics: string;
  synced: boolean;
  matchedTitle?: string;
  matchedArtist?: string;
}

function sanitizeFileBaseName(raw: string): string {
  const cleaned = raw
    .replace(/\.[^.]+$/, '')
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.slice(0, 120) || 'lyrics';
}

export function cleanTitleAndArtistForSearch(
  rawTitle?: string,
  rawArtist?: string,
  fileName?: string
): { title: string; artist: string } {
  let title = (rawTitle || '').trim();
  let artist = (rawArtist || '').trim();

  if (!title && fileName) {
    title = fileName.replace(/\.[^.]+$/, '').trim();
  }

  // Strip common download/quality noise from titles
  title = title
    .replace(/\.(mp3|flac|wav|m4a|ogg|aac|alac|opus|webm)$/i, '')
    .replace(/\((?:official\s*(?:mv|video|audio|lyric(?:s)?)|mv|lyric(?:s)?|audio|hd|hq|320kbps|128kbps|lossless|hi-res)\)/gi, ' ')
    .replace(/\[(?:official\s*(?:mv|video|audio|lyric(?:s)?)|mv|lyric(?:s)?|audio|hd|hq|320kbps|128kbps|lossless|hi-res)\]/gi, ' ')
    .replace(/[_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!artist || GENERIC_ARTISTS_REGEX.test(artist)) {
    const splitParts = title.split(' - ');
    if (splitParts.length >= 2) {
      artist = splitParts[0].trim();
      title = splitParts.slice(1).join(' - ').trim();
    } else {
      artist = '';
    }
  } else {
    artist = artist
      .replace(/\[[^\]]*\]|\([^)]*\)/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  return { title, artist };
}

export function buildLrcFileName(
  track: Pick<Track, 'fileName' | 'title' | 'artist' | 'id'>
): string {
  if (track.fileName && track.fileName.trim()) {
    return `${sanitizeFileBaseName(track.fileName)}.lrc`;
  }
  const cleanArtist =
    track.artist && !GENERIC_ARTISTS_REGEX.test(track.artist.trim())
      ? track.artist.trim()
      : '';
  const base =
    cleanArtist && track.title
      ? `${cleanArtist} - ${track.title}`
      : track.title || track.id || 'lyrics';
  return `${sanitizeFileBaseName(base)}.lrc`;
}

function getCandidateLrcNames(
  track: Pick<Track, 'fileName' | 'title' | 'artist' | 'id'>
): string[] {
  const candidates: string[] = [];
  const primary = buildLrcFileName(track);
  candidates.push(primary);
  const cleanArtist =
    track.artist && !GENERIC_ARTISTS_REGEX.test(track.artist.trim())
      ? track.artist.trim()
      : '';
  if (cleanArtist && track.title) {
    candidates.push(`${sanitizeFileBaseName(`${cleanArtist} - ${track.title}`)}.lrc`);
  }
  if (track.title) {
    candidates.push(`${sanitizeFileBaseName(track.title)}.lrc`);
  }
  return Array.from(new Set(candidates.filter(Boolean)));
}

async function getOpfsTnhacDir(create: boolean): Promise<FileSystemDirectoryHandle | null> {
  if (typeof navigator === 'undefined' || !navigator.storage?.getDirectory) return null;
  try {
    const root = await navigator.storage.getDirectory();
    return await root.getDirectoryHandle('tnhac', { create });
  } catch {
    return null;
  }
}

interface LrcLibItem {
  syncedLyrics?: string;
  plainLyrics?: string;
  trackName?: string;
  artistName?: string;
  duration?: number;
}

function pickBestLrcLibItem(
  items: LrcLibItem[],
  targetDurationSec: number
): OnlineLyricsSearchResult | null {
  if (!Array.isArray(items) || items.length === 0) return null;

  const syncedItems = items.filter((item) => Boolean(item.syncedLyrics?.trim()));
  const pool =
    syncedItems.length > 0
      ? syncedItems
      : items.filter((item) => Boolean(item.plainLyrics?.trim()));
  if (pool.length === 0) return null;

  let chosen = pool[0];
  if (Number.isFinite(targetDurationSec) && targetDurationSec > 5) {
    let bestDiff = Infinity;
    for (const candidate of pool) {
      const d = Number(candidate.duration || 0);
      const diff = d > 0 ? Math.abs(d - targetDurationSec) : 9999;
      if (diff < bestDiff) {
        bestDiff = diff;
        chosen = candidate;
      }
    }
  }

  const syncedText = chosen.syncedLyrics?.trim();
  const plainText = chosen.plainLyrics?.trim();
  const content = syncedText || plainText;
  if (!content) return null;

  return {
    lyrics: content,
    synced: Boolean(syncedText),
    matchedTitle: chosen.trackName,
    matchedArtist: chosen.artistName,
  };
}

export async function searchOnlineLyrics(params: {
  title: string;
  artist?: string;
  duration?: number;
  fileName?: string;
}): Promise<OnlineLyricsSearchResult> {
  const { title, artist } = cleanTitleAndArtistForSearch(
    params.title,
    params.artist,
    params.fileName
  );
  const targetDuration = Number(params.duration || 0);

  if (!title) {
    throw new Error('Cần có tên bài hát để tìm lời online.');
  }

  let networkTried = false;

  // 1. Direct query to LRCLIB (CORS enabled, works on both Web & Android APK without needing backend)
  try {
    networkTried = true;
    if (artist) {
      const getUrl = new URL('https://lrclib.net/api/get');
      getUrl.searchParams.set('track_name', title);
      getUrl.searchParams.set('artist_name', artist);
      if (Number.isFinite(targetDuration) && targetDuration > 5) {
        getUrl.searchParams.set('duration', String(Math.round(targetDuration)));
      }
      const getRes = await fetch(getUrl.toString(), {
        signal: AbortSignal.timeout(6500),
      }).catch(() => null);
      if (getRes?.ok) {
        const item = (await getRes.json()) as LrcLibItem;
        const picked = pickBestLrcLibItem([item], targetDuration);
        if (picked?.synced) return picked;
        if (picked) {
          // Keep searching for synced version first; return plain if search has no synced
          const fallbackPlain = picked;
          const sUrl = new URL('https://lrclib.net/api/search');
          sUrl.searchParams.set('q', `${artist} ${title}`);
          const sRes = await fetch(sUrl.toString(), {
            signal: AbortSignal.timeout(6500),
          }).catch(() => null);
          if (sRes?.ok) {
            const list = (await sRes.json()) as LrcLibItem[];
            const searched = pickBestLrcLibItem(list, targetDuration);
            if (searched?.synced) return searched;
          }
          return fallbackPlain;
        }
      }
    }

    const searchQueries = Array.from(
      new Set([artist ? `${artist} ${title}` : title, title].filter(Boolean))
    );
    let bestPlain: OnlineLyricsSearchResult | null = null;
    for (const q of searchQueries) {
      const sUrl = new URL('https://lrclib.net/api/search');
      sUrl.searchParams.set('q', q);
      const sRes = await fetch(sUrl.toString(), {
        signal: AbortSignal.timeout(6500),
      }).catch(() => null);
      if (sRes?.ok) {
        const list = (await sRes.json()) as LrcLibItem[];
        const picked = pickBestLrcLibItem(list, targetDuration);
        if (picked?.synced) return picked;
        if (picked && !bestPlain) bestPlain = picked;
      }
    }
    if (bestPlain) return bestPlain;
  } catch {
    // Fall through to server proxy lookup
  }

  // 2. Fallback via TNhac server proxy if available
  const canUseServer = !isCapacitorNative() || Boolean(getServerBaseUrl());
  if (canUseServer) {
    try {
      const proxyUrl = new URL(
        resolveApiUrl('/api/lyrics/search'),
        typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000'
      );
      proxyUrl.searchParams.set('title', title);
      if (artist) proxyUrl.searchParams.set('artist', artist);
      if (Number.isFinite(targetDuration) && targetDuration > 0) {
        proxyUrl.searchParams.set('duration', String(Math.round(targetDuration)));
      }
      const res = await fetch(proxyUrl.toString(), {
        signal: AbortSignal.timeout(7000),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          found?: boolean;
          lyrics?: string;
          synced?: boolean;
          matchedTitle?: string;
          matchedArtist?: string;
        };
        if (data.found && data.lyrics?.trim()) {
          return {
            lyrics: data.lyrics.trim(),
            synced: Boolean(data.synced),
            matchedTitle: data.matchedTitle,
            matchedArtist: data.matchedArtist,
          };
        }
      }
    } catch {
      // Ignore proxy failure
    }
  }

  throw new Error(
    networkTried
      ? 'Không tìm thấy lời phù hợp. Bạn có thể sửa tên bài hoặc ca sĩ rồi tìm lại.'
      : 'Không thể kết nối mạng để tìm lời bài hát.'
  );
}

export async function saveLrcToTnhacStorage(
  track: Track,
  lrcContent: string
): Promise<{ fileName: string; savedPath: string }> {
  const fileName = buildLrcFileName(track);
  let savedPath = `tnhac/${fileName}`;

  if (track.source === 'offline') {
    await updateOfflineTrackLyricsInIdb(track.id, lrcContent);
  }

  // Browser OPFS fallback storage inside tnhac/
  try {
    const dir = await getOpfsTnhacDir(true);
    if (dir) {
      const fileHandle = await dir.getFileHandle(fileName, { create: true });
      const writable = await fileHandle.createWritable();
      await writable.write(lrcContent);
      await writable.close();
    }
  } catch {
    // Ignore OPFS unavailable/quota errors
  }

  // Native Android storage inside tnhac/ (Download/tnhac & app external tnhac)
  if (isCapacitorNative()) {
    const nativeRes = await saveNativeLrcFile({
      fileName,
      title: track.title,
      artist: track.artist,
      content: lrcContent,
    });
    if (nativeRes?.ok && nativeRes.path) {
      savedPath = nativeRes.path;
    }
  }

  // Backend tnhac/ storage & online track metadata update
  const canUseServer = !isCapacitorNative() || Boolean(getServerBaseUrl());
  if (canUseServer) {
    try {
      const res = await fetch(resolveApiUrl('/api/lyrics/save'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          trackId: track.id,
          fileName,
          title: track.title,
          artist: track.artist,
          content: lrcContent,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { path?: string };
        if (data.path && !isCapacitorNative()) {
          savedPath = data.path;
        }
      }
    } catch {
      // Ignore offline/disconnected server errors
    }
  }

  return { fileName, savedPath };
}

export async function loadLrcFromTnhacStorage(track: Track): Promise<string | null> {
  const fileName = buildLrcFileName(track);

  // 1. Native Android tnhac/ folder
  if (isCapacitorNative()) {
    const nativeLyrics = await readNativeLrcFile({
      fileName: track.fileName || fileName,
      title: track.title,
      artist: track.artist,
    });
    if (nativeLyrics?.trim()) return nativeLyrics.trim();
  }

  // 2. Browser OPFS tnhac/ folder
  try {
    const dir = await getOpfsTnhacDir(false);
    if (dir) {
      for (const candidate of getCandidateLrcNames(track)) {
        try {
          const fh = await dir.getFileHandle(candidate, { create: false });
          const f = await fh.getFile();
          const text = (await f.text()).trim();
          if (text) return text;
        } catch {
          // Try next candidate
        }
      }
    }
  } catch {
    // Ignore OPFS errors
  }

  // 3. Server tnhac/ folder
  const canUseServer = !isCapacitorNative() || Boolean(getServerBaseUrl());
  if (canUseServer) {
    try {
      const url = new URL(
        resolveApiUrl('/api/lyrics/load'),
        typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000'
      );
      if (track.fileName) url.searchParams.set('fileName', track.fileName);
      if (track.title) url.searchParams.set('title', track.title);
      if (track.artist) url.searchParams.set('artist', track.artist);
      const res = await fetch(url.toString(), { signal: AbortSignal.timeout(3000) });
      if (res.ok) {
        const data = (await res.json()) as { found?: boolean; lyrics?: string };
        if (data.found && data.lyrics?.trim()) {
          return data.lyrics.trim();
        }
      }
    } catch {
      // Ignore unreachable server
    }
  }

  return null;
}

export async function deleteLrcFromTnhacStorage(track: Track): Promise<void> {
  if (track.source === 'offline') {
    await updateOfflineTrackLyricsInIdb(track.id, '');
  }

  try {
    const dir = await getOpfsTnhacDir(false);
    if (dir) {
      for (const candidate of getCandidateLrcNames(track)) {
        try {
          await dir.removeEntry(candidate);
        } catch {
          // Ignore missing candidate
        }
      }
    }
  } catch {
    // Ignore OPFS errors
  }

  if (isCapacitorNative()) {
    await deleteNativeLrcFile({
      fileName: track.fileName || buildLrcFileName(track),
      title: track.title,
      artist: track.artist,
    });
  }

  const canUseServer = !isCapacitorNative() || Boolean(getServerBaseUrl());
  if (canUseServer) {
    try {
      await fetch(resolveApiUrl('/api/lyrics/delete'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          trackId: track.id,
          fileName: track.fileName || buildLrcFileName(track),
          title: track.title,
          artist: track.artist,
        }),
      });
    } catch {
      // Ignore unreachable server
    }
  }
}

function encodeCompactMonoWav(audioBuffer: AudioBuffer, maxBytes = 9 * 1024 * 1024): Blob {
  const durationSec = Math.max(0.5, audioBuffer.duration);
  const maxSamples = Math.max(8000, Math.floor((maxBytes - 44) / 2));
  const candidateRates = [8000, 6000, 4000];
  let targetRate = 4000;
  for (const rate of candidateRates) {
    if (durationSec * rate <= maxSamples) {
      targetRate = rate;
      break;
    }
  }

  const outLength = Math.min(maxSamples, Math.max(1, Math.floor(durationSec * targetRate)));
  const srcRate = audioBuffer.sampleRate;
  const srcLen = audioBuffer.length;
  const numChannels = Math.max(1, Math.min(2, audioBuffer.numberOfChannels));
  const ch0 = audioBuffer.getChannelData(0);
  const ch1 = numChannels > 1 ? audioBuffer.getChannelData(1) : null;

  const wavBuffer = new ArrayBuffer(44 + outLength * 2);
  const view = new DataView(wavBuffer);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i += 1) {
      view.setUint8(offset + i, s.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + outLength * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, targetRate, true);
  view.setUint32(28, targetRate * 2, true); // byte rate
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  writeStr(36, 'data');
  view.setUint32(40, outLength * 2, true);

  const ratio = srcRate / targetRate;
  for (let i = 0; i < outLength; i += 1) {
    const startIdx = Math.min(srcLen - 1, Math.floor(i * ratio));
    const endIdx = Math.min(srcLen, Math.max(startIdx + 1, Math.floor((i + 1) * ratio)));
    let sum = 0;
    const count = endIdx - startIdx;
    for (let s = startIdx; s < endIdx; s += 1) {
      const sample = ch1 ? (ch0[s] + ch1[s]) * 0.5 : ch0[s];
      sum += sample;
    }
    const avg = count > 0 ? sum / count : 0;
    const clamped = Math.max(-1, Math.min(1, avg));
    view.setInt16(44 + i * 2, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
  }

  return new Blob([wavBuffer], { type: 'audio/wav' });
}

const GEMINI_DIRECT_AUDIO_MIME_RE =
  /^audio\/(mpeg|mp3|wav|x-wav|wave|flac|x-flac|ogg|opus|mp4|m4a|x-m4a|aac|x-aac|webm)$/i;

export interface AiLyricsAlignResult {
  vocalStartSec: number;
  timestamps: number[];
}

export async function alignLyricsWithAi(params: {
  track: Track;
  lines: string[];
  duration?: number;
  resolveAudioUrl?: (track: Track) => Promise<string>;
  signal?: AbortSignal;
}): Promise<AiLyricsAlignResult> {
  const { track, lines, duration = 0, resolveAudioUrl, signal } = params;
  if (lines.length === 0) {
    throw new Error('Cần ít nhất 1 dòng lời để bắt nhịp.');
  }

  if (isCapacitorNative() && !getServerBaseUrl()) {
    throw new Error(
      'Cần kết nối máy chủ TNhac để dùng AI bắt nhịp tự động (hoặc nhấn phím Space / Gắn tay).'
    );
  }

  const endpoint = resolveApiUrl('/api/lyrics/align');
  const safeDuration = Number.isFinite(duration) && duration > 0 ? duration : track.duration || 0;

  const parseAlignResponse = async (
    res: Response
  ): Promise<{ needsAudioUpload?: boolean; data?: AiLyricsAlignResult }> => {
    const payload = (await res.json().catch(() => ({}))) as {
      needsAudioUpload?: boolean;
      vocalStartSec?: number;
      timestamps?: number[];
      error?: string;
    };
    if (!res.ok) {
      throw new Error(payload.error || `Lỗi máy chủ AI bắt nhịp (HTTP ${res.status}).`);
    }
    if (payload.needsAudioUpload) {
      return { needsAudioUpload: true };
    }
    if (!Array.isArray(payload.timestamps) || payload.timestamps.length === 0) {
      throw new Error(payload.error || 'AI không trả về danh sách mốc thời gian hợp lệ.');
    }
    return {
      data: {
        vocalStartSec: Number(payload.vocalStartSec || payload.timestamps[0] || 0),
        timestamps: payload.timestamps,
      },
    };
  };

  let shouldUploadAudio =
    track.source === 'offline' ||
    (typeof track.fileSize === 'number' && track.fileSize > 13 * 1024 * 1024);

  if (!shouldUploadAudio) {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal,
      body: JSON.stringify({
        trackId: track.id,
        title: track.title,
        artist: track.artist,
        duration: safeDuration,
        lines,
      }),
    });
    const parsed = await parseAlignResponse(res);
    if (parsed.data) return parsed.data;
    shouldUploadAudio = Boolean(parsed.needsAudioUpload);
  }

  if (!shouldUploadAudio) {
    throw new Error('Không thể lấy dữ liệu âm thanh để AI bắt nhịp.');
  }

  const audioUrl = resolveAudioUrl
    ? await resolveAudioUrl(track)
    : track.localObjectUrl || track.remoteStreamUrl || '';
  if (!audioUrl) {
    throw new Error('Không tìm thấy luồng âm thanh của bài hát này để gửi AI.');
  }

  const audioRes = await fetch(audioUrl, { signal });
  if (!audioRes.ok) {
    throw new Error(`Không đọc được tệp âm thanh bài hát (HTTP ${audioRes.status}).`);
  }
  const rawBlob = await audioRes.blob();
  if (rawBlob.size === 0) {
    throw new Error('Tệp âm thanh rỗng, không thể bắt nhịp.');
  }

  let uploadBlob: Blob = rawBlob;
  let uploadFileName = track.fileName || 'track.mp3';
  const rawMime = (rawBlob.type || '').split(';')[0].trim().toLowerCase();

  if (rawBlob.size > 7.5 * 1024 * 1024 || !GEMINI_DIRECT_AUDIO_MIME_RE.test(rawMime)) {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) {
      throw new Error('Trình duyệt không hỗ trợ nén âm thanh WAV để gửi AI.');
    }
    const ctx = new AudioCtx();
    try {
      const arrayBuf = await rawBlob.arrayBuffer();
      const decoded = await ctx.decodeAudioData(arrayBuf);
      uploadBlob = encodeCompactMonoWav(decoded, 9 * 1024 * 1024);
      uploadFileName = 'track-compact.wav';
    } finally {
      ctx.close().catch(() => {});
    }
  }

  const formData = new FormData();
  formData.append('trackId', track.id);
  formData.append('title', track.title);
  formData.append('artist', track.artist);
  formData.append('duration', String(safeDuration));
  formData.append('lines', JSON.stringify(lines));
  formData.append('audio', uploadBlob, uploadFileName);

  const uploadRes = await fetch(endpoint, {
    method: 'POST',
    signal,
    body: formData,
  });
  const uploadParsed = await parseAlignResponse(uploadRes);
  if (!uploadParsed.data) {
    throw new Error('AI không trả về dữ liệu căn nhịp sau khi phân tích âm thanh.');
  }
  return uploadParsed.data;
}

