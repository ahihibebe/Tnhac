import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { B2ConfigStatus, OnlineStorageStats, Track } from '../src/types/music.ts';
import { ensureDataDir, readB2ConfigFromAdminTxt } from './auth.ts';
import type { B2Credentials } from './b2.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const TRACKS_FILE = path.resolve(DATA_DIR, 'tracks.json');
const B2_CONFIG_FILE = path.resolve(DATA_DIR, 'b2-config.json');
export const LOCAL_AUDIO_DIR = path.resolve(DATA_DIR, 'local_audio');
export const B2_CACHE_DIR = path.resolve(DATA_DIR, 'b2_cache');
const MAX_B2_CACHE_BYTES = 250 * 1024 * 1024;
const DEFAULT_B2_QUOTA_GB = 10;
const BYTES_PER_GB = 1024 * 1024 * 1024;

interface StoredB2Config {
  keyId: string;
  applicationKey: string;
  bucketId: string;
  bucketName: string;
  lastSyncedAt?: string;
  bucketExtraBytes?: number;
  quotaGb?: number;
}

function ensureStorageDirs(): void {
  ensureDataDir();
  if (!fs.existsSync(LOCAL_AUDIO_DIR)) {
    fs.mkdirSync(LOCAL_AUDIO_DIR, { recursive: true });
  }
  if (!fs.existsSync(B2_CACHE_DIR)) {
    fs.mkdirSync(B2_CACHE_DIR, { recursive: true });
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

export function resolveSafeB2CachePath(trackId: string): string {
  ensureStorageDirs();
  const safeId = trackId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const resolved = path.resolve(B2_CACHE_DIR, `${safeId}.cache`);
  if (!resolved.startsWith(B2_CACHE_DIR + path.sep)) {
    throw new Error('Đường dẫn bộ nhớ đệm không hợp lệ.');
  }
  return resolved;
}

export function getCachedB2AudioFile(
  trackId: string,
  expectedSize?: number
): { path: string; size: number } | null {
  try {
    const cachePath = resolveSafeB2CachePath(trackId);
    if (!fs.existsSync(cachePath)) return null;
    const stat = fs.statSync(cachePath);
    if (!stat.isFile() || stat.size <= 0) return null;
    if (expectedSize && expectedSize > 0 && stat.size !== expectedSize) {
      return null;
    }
    return { path: cachePath, size: stat.size };
  } catch {
    return null;
  }
}

function pruneB2CacheIfNeeded(): void {
  try {
    ensureStorageDirs();
    const entries = fs
      .readdirSync(B2_CACHE_DIR)
      .filter((name) => name.endsWith('.cache'))
      .map((name) => {
        const full = path.join(B2_CACHE_DIR, name);
        const stat = fs.statSync(full);
        return { full, size: stat.size, mtimeMs: stat.mtimeMs };
      })
      .sort((a, b) => a.mtimeMs - b.mtimeMs);

    let total = entries.reduce((sum, item) => sum + item.size, 0);
    const targetMax = Math.floor(MAX_B2_CACHE_BYTES * 0.85);
    for (const item of entries) {
      if (total <= MAX_B2_CACHE_BYTES) break;
      try {
        fs.unlinkSync(item.full);
        total -= item.size;
      } catch {
        // Ignore cleanup failure
      }
      if (total <= targetMax) break;
    }
  } catch {
    // Ignore cache prune failure
  }
}

export function saveB2CacheBuffer(trackId: string, buffer: Buffer): void {
  try {
    if (!buffer.byteLength || buffer.byteLength > 50 * 1024 * 1024) return;
    const cachePath = resolveSafeB2CachePath(trackId);
    const tmpPath = `${cachePath}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    fs.writeFileSync(tmpPath, buffer);
    fs.renameSync(tmpPath, cachePath);
    pruneB2CacheIfNeeded();
  } catch {
    // Ignore cache write errors
  }
}

export function finalizeB2CacheTempFile(trackId: string, tempPath: string): void {
  try {
    const cachePath = resolveSafeB2CachePath(trackId);
    fs.renameSync(tempPath, cachePath);
    pruneB2CacheIfNeeded();
  } catch {
    try {
      if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
    } catch {
      // Ignore cleanup failure
    }
  }
}

export function deleteCachedB2AudioFile(trackId: string): void {
  try {
    const cachePath = resolveSafeB2CachePath(trackId);
    if (fs.existsSync(cachePath)) {
      fs.unlinkSync(cachePath);
    }
  } catch {
    // Ignore cleanup errors
  }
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

function seedDefaultTracksIfNeeded(): Track[] {
  ensureStorageDirs();

  const demos = [
    {
      id: 'demo-suong-mai',
      title: 'Sương Mai (Acoustic Pad)',
      artist: 'TTPod Studio',
      album: 'Phòng Thu Trắng',
      fileName: 'demo_suong_mai.wav',
      frequencies: [261.63, 329.63, 392.0, 349.23], // C major progression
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
      frequencies: [220.0, 293.66, 329.63, 246.94], // A minor lo-fi progression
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
      frequencies: [196.0, 246.94, 293.66, 329.63], // G major warm chords
      durationSec: 18,
      bpm: 92,
      lyrics:
        '[00:00.00] Gió Chiều Hồ Tây — Warm Rhodes\n[00:04.50] Giai điệu nhẹ nhàng cho không gian làm việc\n[00:09.50] Tải lên MP3, FLAC, WAV và đồng bộ trên Backblaze.com',
    },
  ];

  const now = new Date().toISOString();
  const seeded: Track[] = [];

  for (const demo of demos) {
    const filePath = resolveSafeLocalAudioPath(demo.fileName);
    if (!fs.existsSync(filePath)) {
      const wavBuf = generateAmbientWavBuffer({
        frequencies: demo.frequencies,
        durationSec: demo.durationSec,
        bpm: demo.bpm,
      });
      fs.writeFileSync(filePath, wavBuf);
    }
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
    return parsed;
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

  const adminTxtB2 = readB2ConfigFromAdminTxt();
  const saved = getStoredB2Config();

  const hasAdminTxtCreds = Boolean(adminTxtB2.keyId && adminTxtB2.applicationKey);
  const hasSavedCreds = Boolean(saved?.keyId && saved?.applicationKey);

  const keyId = adminTxtB2.keyId || saved?.keyId || envKeyId || '';
  const applicationKey = adminTxtB2.applicationKey || saved?.applicationKey || envAppKey || '';

  // Avoid reusing bucket metadata from an unrelated prior keyId
  const savedMatchesKey = Boolean(saved && saved.keyId && saved.keyId === keyId);
  const bucketId =
    adminTxtB2.bucketId ||
    (savedMatchesKey ? saved?.bucketId || '' : '') ||
    (!hasAdminTxtCreds && !hasSavedCreds ? envBucketId : '');
  const bucketName =
    adminTxtB2.bucketName ||
    (savedMatchesKey ? saved?.bucketName || '' : '') ||
    (!hasAdminTxtCreds && !hasSavedCreds ? envBucketName : '');

  const hasApplicationKey = Boolean(applicationKey);
  const appKeyMasked =
    applicationKey.length > 8
      ? `${applicationKey.slice(0, 4)}••••${applicationKey.slice(-4)}`
      : applicationKey
        ? '••••••••'
        : '';

  const source: 'env' | 'saved' | 'none' =
    hasAdminTxtCreds || hasSavedCreds
      ? 'saved'
      : envKeyId && envAppKey
        ? 'env'
        : hasApplicationKey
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

export function getOnlineStorageStats(tracksList?: Track[]): OnlineStorageStats {
  const tracks = tracksList ?? loadTracks();
  const { creds } = getActiveB2Credentials();
  const adminTxtB2 = readB2ConfigFromAdminTxt();
  const saved = getStoredB2Config();

  const b2TracksBytes = tracks
    .filter((t) => t.source === 'b2')
    .reduce((sum, t) => sum + (Number(t.fileSize) || 0), 0);
  const localTracksBytes = tracks
    .filter((t) => t.source !== 'b2')
    .reduce((sum, t) => sum + (Number(t.fileSize) || 0), 0);

  if (creds) {
    const savedMatchesKey = Boolean(saved && saved.keyId && saved.keyId === creds.keyId);
    const envQuotaRaw = Number(process.env.B2_QUOTA_GB);
    const envQuotaGb = Number.isFinite(envQuotaRaw) && envQuotaRaw > 0 ? envQuotaRaw : undefined;
    const quotaGb =
      adminTxtB2.quotaGb ||
      (savedMatchesKey ? saved?.quotaGb : undefined) ||
      envQuotaGb ||
      DEFAULT_B2_QUOTA_GB;

    const totalBytes = Math.round(quotaGb * BYTES_PER_GB);
    const extraBytes =
      savedMatchesKey && typeof saved?.bucketExtraBytes === 'number' && saved.bucketExtraBytes > 0
        ? saved.bucketExtraBytes
        : 0;
    const usedBytes = b2TracksBytes + extraBytes + localTracksBytes;
    const remainingBytes = Math.max(0, totalBytes - usedBytes);

    return {
      totalBytes,
      usedBytes,
      remainingBytes,
      quotaGb,
      source: 'b2',
    };
  }

  try {
    ensureStorageDirs();
    const stats = fs.statfsSync(LOCAL_AUDIO_DIR);
    const totalBytes = stats.blocks * stats.bsize;
    const remainingBytes = stats.bavail * stats.bsize;
    const usedBytes = Math.max(0, totalBytes - remainingBytes);
    return {
      totalBytes,
      usedBytes,
      remainingBytes,
      quotaGb: Number((totalBytes / BYTES_PER_GB).toFixed(2)),
      source: 'local',
    };
  } catch {
    const totalBytes = DEFAULT_B2_QUOTA_GB * BYTES_PER_GB;
    const usedBytes = localTracksBytes;
    return {
      totalBytes,
      usedBytes,
      remainingBytes: Math.max(0, totalBytes - usedBytes),
      quotaGb: DEFAULT_B2_QUOTA_GB,
      source: 'local',
    };
  }
}

export function getPublicB2Status(tracksList?: Track[]): B2ConfigStatus {
  const { creds, source, lastSyncedAt, hasApplicationKey, appKeyMasked } =
    getActiveB2Credentials();
  const storage = getOnlineStorageStats(tracksList);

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
      storage,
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
    storage,
  };
}

export function updateB2LastSyncedAt(resolved?: {
  keyId?: string;
  bucketId?: string;
  bucketName?: string;
  bucketExtraBytes?: number;
}): void {
  const existing = getStoredB2Config();
  const nextKeyId = resolved?.keyId || existing?.keyId || '';
  const keepExisting = Boolean(existing && (!nextKeyId || existing.keyId === nextKeyId));
  saveStoredB2Config({
    keyId: nextKeyId,
    applicationKey: keepExisting ? existing?.applicationKey || '' : '',
    bucketId: resolved?.bucketId || (keepExisting ? existing?.bucketId || '' : ''),
    bucketName: resolved?.bucketName || (keepExisting ? existing?.bucketName || '' : ''),
    lastSyncedAt: new Date().toISOString(),
    bucketExtraBytes:
      typeof resolved?.bucketExtraBytes === 'number'
        ? Math.max(0, resolved.bucketExtraBytes)
        : keepExisting
          ? existing?.bucketExtraBytes
          : undefined,
    quotaGb: keepExisting ? existing?.quotaGb : undefined,
  });
}
