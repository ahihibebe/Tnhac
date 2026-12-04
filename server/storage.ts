import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { B2ConfigStatus, Track } from '../src/types/music.ts';
import { parseAudioTechnicalSpec } from '../src/utils/audioSpec.ts';
import { ensureDataDir } from './auth.ts';
import { getB2StorageStats, type B2Credentials } from './b2.ts';
import { fixMojibakeText } from './metadata.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const TRACKS_FILE = path.resolve(DATA_DIR, 'tracks.json');
const B2_CONFIG_FILE = path.resolve(DATA_DIR, 'b2-config.json');
export const LOCAL_AUDIO_DIR = path.resolve(DATA_DIR, 'local_audio');
export const B2_CACHE_DIR = path.resolve(DATA_DIR, 'b2_cache');
export const TNHAC_LYRICS_DIR = path.resolve(process.cwd(), 'tnhac');

interface StoredB2Config {
  keyId: string;
  applicationKey: string;
  bucketId: string;
  bucketName: string;
  lastSyncedAt?: string;
}

function ensureStorageDirs(): void {
  ensureDataDir();
  if (!fs.existsSync(LOCAL_AUDIO_DIR)) {
    fs.mkdirSync(LOCAL_AUDIO_DIR, { recursive: true });
  }
  if (!fs.existsSync(B2_CACHE_DIR)) {
    fs.mkdirSync(B2_CACHE_DIR, { recursive: true });
  }
  if (!fs.existsSync(TNHAC_LYRICS_DIR)) {
    fs.mkdirSync(TNHAC_LYRICS_DIR, { recursive: true });
  }
}

export function sanitizeLrcFileName(rawName: string): string {
  const base = path.basename(rawName || 'lyrics.lrc')
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .replace(/\.+$/g, '')
    .trim();
  const withoutAudioExt = base.replace(/\.(mp3|flac|wav|ogg|opus|m4a|aac|webm|mp4|alac|lrc)$/i, '').trim();
  const cleanBase = (withoutAudioExt || 'lyrics').slice(0, 140);
  return `${cleanBase}.lrc`;
}

export function resolveSafeLrcPath(fileName: string): string {
  ensureStorageDirs();
  const safeName = sanitizeLrcFileName(fileName);
  const resolved = path.resolve(TNHAC_LYRICS_DIR, safeName);
  if (!resolved.startsWith(TNHAC_LYRICS_DIR + path.sep)) {
    throw new Error('Đường dẫn tệp lời bài hát không hợp lệ.');
  }
  return resolved;
}

export function saveLrcFileInTnhac(fileName: string, content: string): { fileName: string; fullPath: string } {
  const safeName = sanitizeLrcFileName(fileName);
  const fullPath = resolveSafeLrcPath(safeName);
  const tmp = `${fullPath}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmp, content, 'utf8');
  fs.renameSync(tmp, fullPath);
  return { fileName: safeName, fullPath };
}

export function loadLrcFileFromTnhac(candidates: string[]): string | null {
  ensureStorageDirs();
  for (const candidate of candidates) {
    if (!candidate || !candidate.trim()) continue;
    try {
      const p = resolveSafeLrcPath(candidate);
      if (fs.existsSync(p)) {
        const text = fs.readFileSync(p, 'utf8').trim();
        if (text) return text;
      }
    } catch {
      // ignore invalid candidate
    }
  }
  return null;
}

export function deleteLrcFilesFromTnhac(candidates: string[]): boolean {
  ensureStorageDirs();
  let deleted = false;
  for (const candidate of candidates) {
    if (!candidate || !candidate.trim()) continue;
    try {
      const p = resolveSafeLrcPath(candidate);
      if (fs.existsSync(p)) {
        fs.unlinkSync(p);
        deleted = true;
      }
    } catch {
      // ignore invalid candidate
    }
  }
  return deleted;
}

export function resolveSafeB2CachePath(trackId: string, fileName: string): string {
  ensureStorageDirs();
  const safeId = trackId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const ext = (path.extname(fileName) || '.audio').replace(/[^a-zA-Z0-9.]/g, '');
  const resolved = path.resolve(B2_CACHE_DIR, `${safeId}${ext}`);
  if (!resolved.startsWith(B2_CACHE_DIR + path.sep)) {
    throw new Error('Đường dẫn bộ nhớ đệm không hợp lệ.');
  }
  return resolved;
}

export function getCachedB2AudioPath(trackId: string, fileName: string, expectedSize?: number): string | null {
  try {
    const p = resolveSafeB2CachePath(trackId, fileName);
    if (!fs.existsSync(p)) return null;
    const stat = fs.statSync(p);
    if (stat.size <= 0) return null;
    if (expectedSize && expectedSize > 0 && stat.size !== expectedSize) return null;
    return p;
  } catch {
    return null;
  }
}

export function saveCachedB2AudioBuffer(trackId: string, fileName: string, buffer: Buffer): string {
  const target = resolveSafeB2CachePath(trackId, fileName);
  const tmp = `${target}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmp, buffer);
  fs.renameSync(tmp, target);
  return target;
}

export function deleteCachedB2AudioFile(trackId: string, fileName: string): void {
  try {
    const p = resolveSafeB2CachePath(trackId, fileName);
    if (fs.existsSync(p)) fs.unlinkSync(p);
  } catch {
    // ignore
  }
}

export function resolveSafeLocalAudioPath(fileName: string): string {
  ensureStorageDirs();
  const base = path.basename(fileName).replace(/[^a-zA-Z0-9._-]/g, '_');
  const resolved = path.resolve(LOCAL_AUDIO_DIR, base);
  if (!resolved.startsWith(LOCAL_AUDIO_DIR + path.sep)) {
    throw new Error('Đường dẫn tệp âm thanh không hợp lệ.');
  }
  return resolved;
}

// Synthesizes a clean stereo 44.1kHz PCM WAV ambient chord track for immediate demo playback
function generateAmbientWavBuffer(params: {
  frequencies: number[];
  durationSec: number;
  bpm: number;
}): Buffer {
  const sampleRate = 44100;
  const numChannels = 2;
  const bitsPerSample = 16;
  const numSamples = Math.floor(sampleRate * params.durationSec);
  const dataSize = numSamples * numChannels * (bitsPerSample / 8);
  const buffer = Buffer.alloc(44 + dataSize);

  // RIFF header
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write('WAVE', 8);
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16); // Subchunk1Size (16 for PCM)
  buffer.writeUInt16LE(1, 20); // AudioFormat (1 = PCM)
  buffer.writeUInt16LE(numChannels, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * numChannels * (bitsPerSample / 8), 28);
  buffer.writeUInt16LE(numChannels * (bitsPerSample / 8), 32);
  buffer.writeUInt16LE(bitsPerSample, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(dataSize, 40);

  const beatDuration = 60 / params.bpm;

  for (let i = 0; i < numSamples; i += 1) {
    const t = i / sampleRate;
    const beatIndex = Math.floor(t / beatDuration);
    const beatPhase = (t % beatDuration) / beatDuration;

    // Gentle fade in/out at track edges
    const edgeFade = Math.min(1, t / 0.8) * Math.min(1, (params.durationSec - t) / 1.2);
    // Plucked warm Rhodes/piano envelope per beat
    const pluckEnv = Math.exp(-beatPhase * 3.2);

    const rootFreq = params.frequencies[beatIndex % params.frequencies.length];
    const thirdFreq = rootFreq * 1.25;
    const fifthFreq = rootFreq * 1.5;
    const octaveFreq = rootFreq * 2;

    // Warm harmonic blend across bass, mid, and high frequencies for rich TTPod spectrum movement
    const bass = Math.sin(2 * Math.PI * (rootFreq * 0.5) * t) * 0.32;
    const fundamental = Math.sin(2 * Math.PI * rootFreq * t) * 0.3;
    const third = Math.sin(2 * Math.PI * thirdFreq * t) * 0.2 * pluckEnv;
    const fifth = Math.sin(2 * Math.PI * fifthFreq * t) * 0.16 * pluckEnv;
    const shimmer = Math.sin(2 * Math.PI * octaveFreq * t + Math.sin(t * 2.5) * 0.4) * 0.09 * pluckEnv;

    // Subtle soft percussion pulse on beats for rhythmic TTPod bass peak motion
    const kickEnv = Math.exp(-beatPhase * 22);
    const kick = Math.sin(2 * Math.PI * (55 + 90 * kickEnv) * t) * kickEnv * 0.28;

    const left = (bass + fundamental + third * 0.9 + fifth * 1.1 + shimmer + kick) * edgeFade * 0.55;
    const right = (bass + fundamental + third * 1.1 + fifth * 0.9 + shimmer + kick) * edgeFade * 0.55;

    const clampedL = Math.max(-1, Math.min(1, left));
    const clampedR = Math.max(-1, Math.min(1, right));

    const offset = 44 + i * 4;
    buffer.writeInt16LE(Math.round(clampedL * 32767), offset);
    buffer.writeInt16LE(Math.round(clampedR * 32767), offset + 2);
  }

  return buffer;
}

const DEMO_TRACK_SPECS = [
  {
    id: 'demo-suong-mai',
    title: 'Sương Mai (Acoustic Pad)',
    artist: 'TTPod Studio',
    album: 'Phòng Thu Trắng',
    fileName: 'demo_suong_mai.wav',
    frequencies: [261.63, 329.63, 392.0, 349.23],
    durationSec: 18,
    bpm: 84,
    lyrics:
      '[00:00.00] Sương Mai — Acoustic Pad\n[00:03.00] Âm thanh mẫu nền trắng phong cách TTPod\n[00:07.00] Chỉnh ảnh nền và độ trong suốt ở thanh công cụ trên\n[00:12.00] Kết nối Backblaze B2 trong mục Quản trị để đồng bộ nhạc cá nhân',
  },
  {
    id: 'demo-mua-pho-trang',
    title: 'Mưa Rơi Phố Trắng',
    artist: 'Lofi Acoustic',
    album: 'Giai Điệu Mây',
    fileName: 'demo_mua_pho_trang.wav',
    frequencies: [220.0, 293.66, 329.63, 246.94],
    durationSec: 20,
    bpm: 76,
    lyrics:
      '[00:00.00] Mưa Rơi Phố Trắng — Lofi Acoustic\n[00:04.00] Nhịp bass trầm ấm kích hoạt sóng cột TTPod\n[00:09.00] Chuyển đổi giữa Sóng cột, Sóng lượn và Đĩa xoay\n[00:14.00] Hỗ trợ Equalizer 5 băng tần thời gian thực',
  },
  {
    id: 'demo-gio-chieu-ho-tay',
    title: 'Gió Chiều Hồ Tây',
    artist: 'Warm Rhodes',
    album: 'Bản Thu Cá Nhân',
    fileName: 'demo_gio_chieu_ho_tay.wav',
    frequencies: [196.0, 246.94, 293.66, 329.63],
    durationSec: 18,
    bpm: 92,
    lyrics:
      '[00:00.00] Gió Chiều Hồ Tây — Warm Rhodes\n[00:04.50] Giai điệu nhẹ nhàng cho không gian làm việc\n[00:09.50] Tải lên MP3, FLAC, WAV và đồng bộ trên Backblaze.com',
  },
];

function ensureDemoAudioFile(demoId: string): void {
  const spec = DEMO_TRACK_SPECS.find((d) => d.id === demoId);
  if (!spec) return;
  const filePath = resolveSafeLocalAudioPath(spec.fileName);
  if (!fs.existsSync(filePath)) {
    const wavBuf = generateAmbientWavBuffer({
      frequencies: spec.frequencies,
      durationSec: spec.durationSec,
      bpm: spec.bpm,
    });
    fs.writeFileSync(filePath, wavBuf);
  }
}

function seedDefaultTracksIfNeeded(): Track[] {
  ensureStorageDirs();

  const now = new Date().toISOString();
  const seeded: Track[] = [];

  for (const demo of DEMO_TRACK_SPECS) {
    ensureDemoAudioFile(demo.id);
    const filePath = resolveSafeLocalAudioPath(demo.fileName);
    const stats = fs.statSync(filePath);
    seeded.push({
      id: demo.id,
      title: demo.title,
      artist: demo.artist,
      album: demo.album,
      duration: demo.durationSec,
      format: 'WAV',
      fileName: demo.fileName,
      fileSize: stats.size,
      source: 'local',
      lyrics: demo.lyrics,
      createdAt: now,
      updatedAt: now,
    });
  }

  saveTracks(seeded);
  return seeded;
}

export function loadTracks(): Track[] {
  ensureStorageDirs();
  if (!fs.existsSync(TRACKS_FILE)) {
    return seedDefaultTracksIfNeeded();
  }
  try {
    const raw = fs.readFileSync(TRACKS_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Track[];
    if (!Array.isArray(parsed)) return seedDefaultTracksIfNeeded();
    return parsed.map((t) => {
      if (t.source === 'local' && t.id.startsWith('demo-')) {
        ensureDemoAudioFile(t.id);
      }
      let nextTrack: Track = {
        ...t,
        title: fixMojibakeText(t.title) || t.title,
        artist: fixMojibakeText(t.artist) || t.artist,
        album: fixMojibakeText(t.album) || t.album,
      };
      if (!nextTrack.sampleRate || !nextTrack.bitDepth) {
        try {
          const audioPath =
            nextTrack.source === 'local'
              ? resolveSafeLocalAudioPath(nextTrack.fileName)
              : getCachedB2AudioPath(nextTrack.id, nextTrack.fileName, nextTrack.fileSize);
          if (audioPath && fs.existsSync(audioPath)) {
            const fd = fs.openSync(audioPath, 'r');
            const buf = Buffer.alloc(65536);
            const bytesRead = fs.readSync(fd, buf, 0, 65536, 0);
            fs.closeSync(fd);
            const spec = parseAudioTechnicalSpec(
              new Uint8Array(buf.buffer, buf.byteOffset, bytesRead),
              nextTrack.fileName,
              nextTrack.fileSize,
              nextTrack.duration
            );
            nextTrack = {
              ...nextTrack,
              sampleRate: nextTrack.sampleRate || spec.sampleRate,
              bitDepth: nextTrack.bitDepth || spec.bitDepth,
              bitrateKbps: nextTrack.bitrateKbps || spec.bitrateKbps,
              isLossless: nextTrack.isLossless !== undefined ? nextTrack.isLossless : spec.isLossless,
            };
          }
        } catch {
          // Non-fatal header probe error
        }
      }
      return nextTrack;
    });
  } catch {
    return seedDefaultTracksIfNeeded();
  }
}

export function saveTracks(tracks: Track[]): void {
  ensureStorageDirs();
  const tmpFile = `${TRACKS_FILE}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(tracks, null, 2), 'utf8');
  fs.renameSync(tmpFile, TRACKS_FILE);
}

export function saveLocalAudioBuffer(fileName: string, buffer: Buffer): string {
  const safeName = `${Date.now()}_${path.basename(fileName).replace(/[^a-zA-Z0-9._-]/g, '_')}`;
  const fullPath = resolveSafeLocalAudioPath(safeName);
  fs.writeFileSync(fullPath, buffer);
  return safeName;
}

export function deleteLocalAudioFile(fileName: string): void {
  try {
    const fullPath = resolveSafeLocalAudioPath(fileName);
    if (fs.existsSync(fullPath)) {
      fs.unlinkSync(fullPath);
    }
  } catch {
    // Ignore missing local file
  }
}

export function getStoredB2Config(): StoredB2Config | null {
  ensureStorageDirs();
  if (!fs.existsSync(B2_CONFIG_FILE)) return null;
  try {
    const raw = fs.readFileSync(B2_CONFIG_FILE, 'utf8');
    return JSON.parse(raw) as StoredB2Config;
  } catch {
    return null;
  }
}

export function saveStoredB2Config(config: StoredB2Config): void {
  ensureStorageDirs();
  const tmpFile = `${B2_CONFIG_FILE}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(config, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmpFile, B2_CONFIG_FILE);
}

export function getActiveB2Credentials(): {
  creds: B2Credentials | null;
  source: 'env' | 'saved' | 'none';
  lastSyncedAt?: string;
  hasApplicationKey: boolean;
  appKeyMasked: string;
} {
  const envKeyId = process.env.B2_KEY_ID?.trim() || '';
  const envAppKey = process.env.B2_APPLICATION_KEY?.trim() || '';
  const envBucketId = process.env.B2_BUCKET_ID?.trim() || '';
  const envBucketName = process.env.B2_BUCKET_NAME?.trim() || '';

  const saved = getStoredB2Config();
  const hasSavedCreds = Boolean(saved?.keyId && saved?.applicationKey);
  const hasEnvCreds = Boolean(envKeyId && envAppKey);

  const keyId = hasSavedCreds ? saved!.keyId : envKeyId || saved?.keyId || '';
  const applicationKey = hasSavedCreds ? saved!.applicationKey : envAppKey || saved?.applicationKey || '';
  const bucketId = hasSavedCreds
    ? saved!.bucketId || envBucketId
    : envBucketId || saved?.bucketId || '';
  const bucketName = hasSavedCreds
    ? saved!.bucketName || envBucketName
    : envBucketName || saved?.bucketName || '';

  const hasApplicationKey = Boolean(applicationKey);
  const appKeyMasked =
    applicationKey.length > 8
      ? `${applicationKey.slice(0, 4)}••••${applicationKey.slice(-4)}`
      : applicationKey
        ? '••••••••'
        : '';

  const source: 'env' | 'saved' | 'none' = hasSavedCreds
    ? 'saved'
    : hasEnvCreds
      ? 'env'
      : 'none';

  if (keyId && applicationKey) {
    return {
      creds: {
        keyId,
        applicationKey,
        bucketId,
        bucketName,
      },
      source,
      lastSyncedAt: saved?.lastSyncedAt,
      hasApplicationKey,
      appKeyMasked,
    };
  }

  return {
    creds: null,
    source: hasApplicationKey ? 'env' : 'none',
    lastSyncedAt: saved?.lastSyncedAt,
    hasApplicationKey,
    appKeyMasked,
  };
}

export function getPublicB2Status(): B2ConfigStatus {
  const { creds, source, lastSyncedAt, hasApplicationKey, appKeyMasked } =
    getActiveB2Credentials();
  const tracks = loadTracks();

  if (!creds) {
    return {
      configured: false,
      hasApplicationKey,
      appKeyMasked,
      keyIdMasked: '',
      bucketName: '',
      bucketId: '',
      source,
      lastSyncedAt,
      storage: getB2StorageStats(tracks, ''),
    };
  }

  const keyIdMasked =
    creds.keyId.length > 8
      ? `${creds.keyId.slice(0, 4)}••••${creds.keyId.slice(-4)}`
      : '••••••••';

  return {
    configured: true,
    hasApplicationKey,
    appKeyMasked,
    keyIdMasked,
    bucketName: creds.bucketName,
    bucketId: creds.bucketId,
    source,
    lastSyncedAt,
    storage: getB2StorageStats(tracks, creds.bucketName),
  };
}

export function updateB2LastSyncedAt(): void {
  const existing = getStoredB2Config();
  if (existing) {
    existing.lastSyncedAt = new Date().toISOString();
    saveStoredB2Config(existing);
  } else {
    saveStoredB2Config({
      keyId: '',
      applicationKey: '',
      bucketId: '',
      bucketName: '',
      lastSyncedAt: new Date().toISOString(),
    });
  }
}
