import type { FormatFilter, Track } from '../types/music';

export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function formatFileSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '—';
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(0)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(1)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

const ONE_GB_BYTES = 1024 * 1024 * 1024;

export function formatGb(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 GB';
  const gb = bytes / ONE_GB_BYTES;
  return `${gb >= 10 ? gb.toFixed(1) : gb.toFixed(2)} GB`;
}

/**
 * Hiển thị dạng MB khi dưới 1 GB (vd: 154.8 MB) và chỉ chuyển sang GB khi đạt >= 1 GB (vd: 1.1 GB).
 */
export function formatMbAndGb(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0.0 MB';
  if (bytes < ONE_GB_BYTES) {
    const mb = bytes / (1024 * 1024);
    return `${mb.toFixed(1)} MB`;
  }
  const gb = bytes / ONE_GB_BYTES;
  return `${gb.toFixed(1)} GB`;
}

export function formatSampleRateKhz(sampleRate?: number): string {
  if (!sampleRate || !Number.isFinite(sampleRate) || sampleRate <= 0) return '';
  const khz = sampleRate / 1000;
  return Number.isInteger(khz) ? `${khz} kHz` : `${khz.toFixed(1)} kHz`;
}

export function formatBitAndKhz(
  track: Pick<Track, 'bitDepth' | 'sampleRate' | 'bitrateKbps' | 'format' | 'duration' | 'fileSize'>
): string {
  const khzLabel = formatSampleRateKhz(track.sampleRate);
  if (track.bitDepth && track.bitDepth > 0 && khzLabel) {
    return `${track.bitDepth}-bit / ${khzLabel}`;
  }
  if (track.bitDepth && track.bitDepth > 0) {
    return `${track.bitDepth}-bit`;
  }

  let kbps = track.bitrateKbps && track.bitrateKbps > 0 ? track.bitrateKbps : 0;
  if (!kbps && track.duration > 0 && track.fileSize > 0) {
    kbps = Math.round((track.fileSize * 8) / (track.duration * 1000));
  }

  if (kbps > 0 && khzLabel) {
    return `${kbps}k / ${khzLabel}`;
  }
  if (khzLabel) return khzLabel;
  if (kbps > 0) return `${kbps} kbps`;
  return '';
}

const LOSSLESS_FORMATS = new Set([
  'flac',
  'wav',
  'alac',
  'aiff',
  'aif',
  'dsd',
  'dsf',
  'dff',
  'wv',
  'ape',
]);

export function isHiResAudio(
  track: Pick<Track, 'format' | 'bitDepth' | 'sampleRate' | 'bitrateKbps' | 'duration' | 'fileSize' | 'isLossless'>
): boolean {
  const fmt = (track.format || '').toLowerCase();
  const isLosslessContainer =
    track.isLossless === true || LOSSLESS_FORMATS.has(fmt);

  if (!isLosslessContainer) return false;

  if (track.bitDepth && track.bitDepth >= 24) return true;
  if (track.sampleRate && track.sampleRate > 48000) return true;

  // Fallback for high-bitrate WAV/FLAC when headers weren't cached yet
  if (fmt === 'wav') {
    const kbps =
      track.bitrateKbps && track.bitrateKbps > 0
        ? track.bitrateKbps
        : track.duration > 0 && track.fileSize > 0
          ? (track.fileSize * 8) / (track.duration * 1000)
          : 0;
    if (kbps >= 2000) return true;
  }

  return false;
}

export function isHiFiTrack(
  track: Pick<Track, 'format' | 'bitDepth' | 'sampleRate' | 'bitrateKbps' | 'duration' | 'fileSize' | 'isLossless'>
): boolean {
  if (isHiResAudio(track)) return true;
  if (track.isLossless === true) return true;
  const fmt = (track.format || '').toLowerCase();
  if (LOSSLESS_FORMATS.has(fmt)) return true;
  if ((fmt === 'm4a' || fmt === 'mp4') && track.bitDepth && track.bitDepth >= 16) {
    const kbps =
      track.bitrateKbps && track.bitrateKbps > 0
        ? track.bitrateKbps
        : track.duration > 0 && track.fileSize > 0
          ? (track.fileSize * 8) / (track.duration * 1000)
          : 0;
    if (kbps >= 600) return true;
  }
  return false;
}

export function isLosslessAudio(
  track: Pick<Track, 'format' | 'bitDepth' | 'sampleRate' | 'bitrateKbps' | 'duration' | 'fileSize' | 'isLossless'>
): boolean {
  if (track.isLossless === true) return true;
  const fmt = (track.format || '').toLowerCase();
  if (LOSSLESS_FORMATS.has(fmt)) return true;
  return isHiFiTrack(track);
}

export interface LyricWordToken {
  time: number | null;
  text: string;
}

export interface LyricLine {
  time: number | null;
  text: string;
  words?: LyricWordToken[];
}

const LRC_META_TAG_REGEX = /^\[(?:ti|ar|al|au|lr|length|by|offset|re|ve|id):[^\]]*\]$/i;
const INLINE_WORD_TIME_REGEX = /<(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?>/g;

function parseWordTokens(text: string): LyricWordToken[] | undefined {
  const matches = Array.from(text.matchAll(INLINE_WORD_TIME_REGEX));
  if (matches.length === 0) return undefined;
  const tokens: LyricWordToken[] = [];
  for (let i = 0; i < matches.length; i += 1) {
    const m = matches[i];
    const startIdx = (m.index ?? 0) + m[0].length;
    const endIdx = i + 1 < matches.length ? (matches[i + 1].index ?? text.length) : text.length;
    const segment = text.slice(startIdx, endIdx);
    if (!segment) continue;
    const mins = Number(m[1]);
    const secs = Number(m[2]);
    const ms = Number((m[3] || '0').padEnd(3, '0').slice(0, 3));
    tokens.push({
      time: mins * 60 + secs + ms / 1000,
      text: segment,
    });
  }
  return tokens.length > 0 ? tokens : undefined;
}

export function parseLyrics(raw?: string): LyricLine[] {
  if (!raw || !raw.trim()) return [];
  const rows = raw.split(/\r?\n/);
  const out: LyricLine[] = [];
  const timeRegex = /\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g;

  for (const row of rows) {
    const trimmed = row.trim();
    if (!trimmed) continue;
    if (LRC_META_TAG_REGEX.test(trimmed)) continue;
    const matches = Array.from(trimmed.matchAll(timeRegex));
    const withoutLineTags = trimmed.replace(timeRegex, '').trim();
    const words = parseWordTokens(withoutLineTags);
    const cleanText = withoutLineTags.replace(INLINE_WORD_TIME_REGEX, '').trim();
    if (!cleanText) continue;

    if (matches.length === 0) {
      out.push({ time: null, text: cleanText, words });
    } else {
      for (const m of matches) {
        const mins = Number(m[1]);
        const secs = Number(m[2]);
        const msStr = (m[3] || '0').padEnd(3, '0').slice(0, 3);
        const ms = Number(msStr);
        out.push({ time: mins * 60 + secs + ms / 1000, text: cleanText, words });
      }
    }
  }

  return out.sort((a, b) => {
    if (a.time === null && b.time === null) return 0;
    if (a.time === null) return 1;
    if (b.time === null) return -1;
    return a.time - b.time;
  });
}

export interface KaraokeWordToken {
  word: string;
  startTime: number;
  endTime: number;
}

export function buildLineKaraokeTokens(
  line: LyricLine,
  idx: number,
  lines: LyricLine[],
  durationSec: number
): KaraokeWordToken[] {
  const lineStart = line.time;
  if (lineStart === null) return [];

  let nextLineTime = durationSec > lineStart + 0.5 ? durationSec : lineStart + 4.5;
  for (let j = idx + 1; j < lines.length; j += 1) {
    if (lines[j].time !== null) {
      nextLineTime = Math.max(lineStart + 0.4, lines[j].time as number);
      break;
    }
  }

  // Enhanced word-level LRC (<mm:ss.xx>) timing when available
  if (line.words && line.words.length > 0) {
    const out: KaraokeWordToken[] = [];
    for (let wIdx = 0; wIdx < line.words.length; wIdx += 1) {
      const seg = line.words[wIdx];
      const segStart = seg.time ?? lineStart;
      const nextSeg = line.words[wIdx + 1];
      const segEnd = Math.max(
        segStart + 0.12,
        nextSeg?.time !== null && nextSeg?.time !== undefined ? nextSeg.time : nextLineTime
      );
      const subWords = seg.text.trim().split(/\s+/).filter(Boolean);
      if (subWords.length === 0) continue;
      if (subWords.length === 1) {
        out.push({ word: subWords[0], startTime: segStart, endTime: segEnd });
      } else {
        const totalChars = subWords.reduce((s, w) => s + Math.max(1, w.length), 0);
        let acc = 0;
        for (const sw of subWords) {
          const weight = Math.max(1, sw.length);
          const sTime = segStart + (acc / totalChars) * (segEnd - segStart);
          acc += weight;
          const eTime = segStart + (acc / totalChars) * (segEnd - segStart);
          out.push({ word: sw, startTime: sTime, endTime: eTime });
        }
      }
    }
    if (out.length > 0) return out;
  }

  const words = line.text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];

  const weights = words.map((w) => Math.max(1, w.length) + 0.6);
  const totalWeight = weights.reduce((sum, w) => sum + w, 0);
  const rawSpan = Math.max(0.6, nextLineTime - lineStart);
  const singSpan =
    rawSpan <= 7
      ? rawSpan * 0.94
      : Math.min(rawSpan * 0.92, Math.max(2.4, totalWeight * 0.14));

  let cumWeight = 0;
  return words.map((word, wIdx) => {
    const weight = weights[wIdx];
    const startTime = lineStart + (cumWeight / totalWeight) * singSpan;
    cumWeight += weight;
    const endTime = lineStart + (cumWeight / totalWeight) * singSpan;
    return { word, startTime, endTime };
  });
}

export function resolveTrackFolderName(track: Pick<Track, 'folderName' | 'album'>): string {
  const scanned = (track.folderName || '').trim();
  if (scanned) return scanned;
  const album = (track.album || '').trim();
  if (album && !/^(<unknown>|unknown|unknown album|nghệ sĩ chưa xác định)$/i.test(album)) {
    return album;
  }
  return 'Thư mục khác';
}

export function estimateBitrateKbps(
  track: Pick<Track, 'bitrateKbps' | 'duration' | 'fileSize'>
): number {
  if (track.bitrateKbps && track.bitrateKbps > 0) return track.bitrateKbps;
  if (track.duration > 0 && track.fileSize > 0) {
    return (track.fileSize * 8) / (track.duration * 1000);
  }
  return 0;
}

export function matchesFormatFilter(track: Track, filter: FormatFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'hires') return isHiResAudio(track);
  if (filter === 'lossless') return isLosslessAudio(track);
  const fmt = (track.format || '').toLowerCase();
  if (filter === 'flac') return fmt === 'flac';
  if (filter === 'wav') return fmt === 'wav';
  if (filter === 'mp3') return fmt === 'mp3';
  if (filter === 'm4a') return fmt === 'm4a' || fmt === 'aac' || fmt === 'mp4' || fmt === 'alac';
  if (filter === 'ogg') return fmt === 'ogg' || fmt === 'opus';
  if (filter === '320') {
    if (isLosslessAudio(track)) return false;
    if (/320/.test(track.fileName) || /320/.test(track.title)) return true;
    return estimateBitrateKbps(track) >= 290;
  }
  if (filter === '128') {
    if (isLosslessAudio(track)) return false;
    const kbps = estimateBitrateKbps(track);
    if (kbps > 0) return kbps <= 160;
    return /128/.test(track.fileName) || /128/.test(track.title);
  }
  return true;
}
