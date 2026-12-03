import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ensureDataDir } from './auth.ts';
import { parseAudioTechnicalSpec } from '../src/utils/audioSpec.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
export const COVERS_DIR = path.resolve(DATA_DIR, 'covers');

export interface ExtractedAudioMeta {
  title?: string;
  artist?: string;
  album?: string;
  lyrics?: string;
  coverBuffer?: Buffer;
  coverMime?: 'image/jpeg' | 'image/png' | 'image/webp';
  sampleRate?: number;
  bitDepth?: number;
  bitrateKbps?: number;
  isLossless?: boolean;
  durationSec?: number;
}

function ensureCoversDir(): void {
  ensureDataDir();
  if (!fs.existsSync(COVERS_DIR)) {
    fs.mkdirSync(COVERS_DIR, { recursive: true });
  }
}

export function resolveSafeCoverPath(fileName: string): string {
  ensureCoversDir();
  const base = path.basename(fileName).replace(/[^a-zA-Z0-9._-]/g, '_');
  const resolved = path.resolve(COVERS_DIR, base);
  if (!resolved.startsWith(COVERS_DIR + path.sep)) {
    throw new Error('Đường dẫn ảnh bìa không hợp lệ.');
  }
  return resolved;
}

export function detectImageMimeFromBuffer(
  buf: Buffer
): 'image/jpeg' | 'image/png' | 'image/webp' | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg';
  }
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return 'image/png';
  }
  if (
    buf.toString('ascii', 0, 4) === 'RIFF' &&
    buf.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

export function saveTrackCoverBuffer(
  trackId: string,
  buffer: Buffer,
  mime: 'image/jpeg' | 'image/png' | 'image/webp'
): string {
  const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
  const safeId = trackId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const fileName = `${safeId}.${ext}`;
  const fullPath = resolveSafeCoverPath(fileName);
  fs.writeFileSync(fullPath, buffer);
  return fileName;
}

export function findLocalCoverFile(trackId: string): { path: string; mime: string } | null {
  ensureCoversDir();
  const safeId = trackId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const candidates: Array<{ ext: string; mime: string }> = [
    { ext: 'jpg', mime: 'image/jpeg' },
    { ext: 'png', mime: 'image/png' },
    { ext: 'webp', mime: 'image/webp' },
  ];
  for (const c of candidates) {
    const p = resolveSafeCoverPath(`${safeId}.${c.ext}`);
    if (fs.existsSync(p)) {
      return { path: p, mime: c.mime };
    }
  }
  return null;
}

export function deleteLocalCoverFile(trackId: string): void {
  const found = findLocalCoverFile(trackId);
  if (found && fs.existsSync(found.path)) {
    try {
      fs.unlinkSync(found.path);
    } catch {
      // Ignore cleanup errors
    }
  }
}

export function fixMojibakeText(input?: string): string {
  if (!input) return '';
  let text = input.replace(/\0+/g, '').trim();
  if (!text) return '';

  // Repair UTF-8 bytes previously misread as Latin-1 / Windows-1252
  if (/[\u00C2\u00C3\u00C4\u00C5\u00E1\u00E2]/.test(text)) {
    try {
      const latin1Buf = Buffer.from(text, 'latin1');
      // Only accept if text characters were actually <= 0xFF
      if (Buffer.from(latin1Buf.toString('latin1'), 'latin1').length === text.length) {
        const repaired = new TextDecoder('utf-8', { fatal: true }).decode(latin1Buf).trim();
        if (repaired && !repaired.includes('\uFFFD')) {
          text = repaired;
        }
      }
    } catch {
      // Keep original if not a valid UTF-8 sequence
    }
  }
  return text;
}

function decodeId3Text(encodingByte: number, raw: Buffer): string {
  if (raw.length === 0) return '';
  let text = '';
  if (encodingByte === 0) {
    // ID3v2 ISO-8859-1 frames often actually store UTF-8 or Windows-1258 Vietnamese bytes
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(raw);
    } catch {
      try {
        text = new TextDecoder('windows-1258').decode(raw);
      } catch {
        try {
          text = new TextDecoder('windows-1252').decode(raw);
        } catch {
          text = raw.toString('latin1');
        }
      }
    }
  } else if (encodingByte === 1) {
    // UTF-16 with BOM
    if (raw.length >= 2 && raw[0] === 0xfe && raw[1] === 0xff) {
      const swapped = Buffer.alloc(raw.length - 2);
      for (let i = 2; i + 1 < raw.length; i += 2) {
        swapped[i - 2] = raw[i + 1];
        swapped[i - 1] = raw[i];
      }
      text = swapped.toString('utf16le');
    } else if (raw.length >= 2 && raw[0] === 0xff && raw[1] === 0xfe) {
      text = raw.subarray(2).toString('utf16le');
    } else {
      text = raw.toString('utf16le');
    }
  } else if (encodingByte === 2) {
    // UTF-16BE without BOM
    const swapped = Buffer.alloc(raw.length);
    for (let i = 0; i + 1 < raw.length; i += 2) {
      swapped[i] = raw[i + 1];
      swapped[i + 1] = raw[i];
    }
    text = swapped.toString('utf16le');
  } else {
    text = raw.toString('utf8');
  }
  return fixMojibakeText(text);
}

function findNullTerminator(buf: Buffer, start: number, encoding: number): number {
  if (encoding === 1 || encoding === 2) {
    for (let i = start; i + 1 < buf.length; i += 2) {
      if (buf[i] === 0 && buf[i + 1] === 0) return i;
    }
    return -1;
  }
  return buf.indexOf(0, start);
}

function parseId3v2(buffer: Buffer): ExtractedAudioMeta {
  const result: ExtractedAudioMeta = {};
  if (buffer.length < 10 || buffer.toString('ascii', 0, 3) !== 'ID3') {
    return result;
  }

  const versionMajor = buffer[3];
  const flags = buffer[5];
  const tagSize =
    ((buffer[6] & 0x7f) << 21) |
    ((buffer[7] & 0x7f) << 14) |
    ((buffer[8] & 0x7f) << 7) |
    (buffer[9] & 0x7f);

  let offset = 10;
  // Extended header
  if (flags & 0x40 && buffer.length >= offset + 4) {
    const extSize =
      versionMajor === 4
        ? ((buffer[offset] & 0x7f) << 21) |
          ((buffer[offset + 1] & 0x7f) << 14) |
          ((buffer[offset + 2] & 0x7f) << 7) |
          (buffer[offset + 3] & 0x7f)
        : buffer.readUInt32BE(offset);
    offset += extSize;
  }

  const end = Math.min(buffer.length, 10 + tagSize);

  while (offset + 10 <= end) {
    if (versionMajor === 2) {
      if (offset + 6 > end) break;
      const frameId = buffer.toString('ascii', offset, offset + 3);
      if (frameId === '\0\0\0' || !/^[A-Z0-9]{3}$/.test(frameId)) break;
      const frameSize =
        (buffer[offset + 3] << 16) | (buffer[offset + 4] << 8) | buffer[offset + 5];
      const payloadStart = offset + 6;
      const payloadEnd = Math.min(end, payloadStart + frameSize);
      const payload = buffer.subarray(payloadStart, payloadEnd);

      if (frameId === 'TT2' && payload.length > 1) {
        result.title = decodeId3Text(payload[0], payload.subarray(1));
      } else if (frameId === 'TP1' && payload.length > 1) {
        result.artist = decodeId3Text(payload[0], payload.subarray(1));
      } else if (frameId === 'TAL' && payload.length > 1) {
        result.album = decodeId3Text(payload[0], payload.subarray(1));
      } else if (frameId === 'PIC' && payload.length > 6 && !result.coverBuffer) {
        const encoding = payload[0];
        const descEnd = findNullTerminator(payload, 5, encoding);
        const imgStart = descEnd >= 0 ? descEnd + (encoding === 1 || encoding === 2 ? 2 : 1) : 6;
        const imgSlice = payload.subarray(imgStart);
        const mime = detectImageMimeFromBuffer(imgSlice);
        if (mime) {
          result.coverBuffer = Buffer.from(imgSlice);
          result.coverMime = mime;
        }
      }
      offset = payloadStart + frameSize;
      continue;
    }

    const frameId = buffer.toString('ascii', offset, offset + 4);
    if (frameId === '\0\0\0\0' || !/^[A-Z0-9]{4}$/.test(frameId)) break;

    const frameSize =
      versionMajor === 4
        ? ((buffer[offset + 4] & 0x7f) << 21) |
          ((buffer[offset + 5] & 0x7f) << 14) |
          ((buffer[offset + 6] & 0x7f) << 7) |
          (buffer[offset + 7] & 0x7f)
        : buffer.readUInt32BE(offset + 4);

    if (frameSize <= 0) break;
    const payloadStart = offset + 10;
    const payloadEnd = Math.min(end, payloadStart + frameSize);
    const payload = buffer.subarray(payloadStart, payloadEnd);

    if (frameId === 'TIT2' && payload.length > 1) {
      result.title = decodeId3Text(payload[0], payload.subarray(1));
    } else if (frameId === 'TPE1' && payload.length > 1) {
      result.artist = decodeId3Text(payload[0], payload.subarray(1));
    } else if (frameId === 'TALB' && payload.length > 1) {
      result.album = decodeId3Text(payload[0], payload.subarray(1));
    } else if (frameId === 'USLT' && payload.length > 5 && !result.lyrics) {
      const encoding = payload[0];
      const descEnd = findNullTerminator(payload, 4, encoding);
      if (descEnd >= 0) {
        const textStart = descEnd + (encoding === 1 || encoding === 2 ? 2 : 1);
        result.lyrics = decodeId3Text(encoding, payload.subarray(textStart));
      }
    } else if (frameId === 'APIC' && payload.length > 6 && !result.coverBuffer) {
      const encoding = payload[0];
      const mimeEnd = payload.indexOf(0, 1);
      if (mimeEnd > 0) {
        const descStart = mimeEnd + 2; // skip null + pictureType byte
        const descEnd = findNullTerminator(payload, descStart, encoding);
        const imgStart =
          descEnd >= 0 ? descEnd + (encoding === 1 || encoding === 2 ? 2 : 1) : descStart;
        const imgSlice = payload.subarray(imgStart);
        const mime = detectImageMimeFromBuffer(imgSlice);
        if (mime) {
          result.coverBuffer = Buffer.from(imgSlice);
          result.coverMime = mime;
        }
      }
    }

    offset = payloadStart + frameSize;
  }

  return result;
}

function parseFlac(buffer: Buffer): ExtractedAudioMeta {
  const result: ExtractedAudioMeta = {};
  if (buffer.length < 8 || buffer.toString('ascii', 0, 4) !== 'fLaC') {
    return result;
  }

  let offset = 4;
  while (offset + 4 <= buffer.length) {
    const header = buffer[offset];
    const isLast = (header & 0x80) !== 0;
    const blockType = header & 0x7f;
    const blockSize =
      (buffer[offset + 1] << 16) | (buffer[offset + 2] << 8) | buffer[offset + 3];
    const blockStart = offset + 4;
    const blockEnd = Math.min(buffer.length, blockStart + blockSize);
    const block = buffer.subarray(blockStart, blockEnd);

    if (blockType === 4 && block.length >= 8) {
      // VORBIS_COMMENT
      try {
        let p = 0;
        const vendorLen = block.readUInt32LE(p);
        p += 4 + vendorLen;
        if (p + 4 <= block.length) {
          const count = block.readUInt32LE(p);
          p += 4;
          for (let i = 0; i < count && p + 4 <= block.length; i += 1) {
            const len = block.readUInt32LE(p);
            p += 4;
            if (p + len > block.length) break;
            const entry = block.toString('utf8', p, p + len);
            p += len;
            const eq = entry.indexOf('=');
            if (eq > 0) {
              const key = entry.slice(0, eq).toUpperCase();
              const val = entry.slice(eq + 1).trim();
              if (key === 'TITLE' && val) result.title = val;
              else if (key === 'ARTIST' && val) result.artist = val;
              else if (key === 'ALBUM' && val) result.album = val;
              else if (key === 'LYRICS' && val) result.lyrics = val;
            }
          }
        }
      } catch {
        // Ignore malformed vorbis block
      }
    } else if (blockType === 6 && block.length > 32 && !result.coverBuffer) {
      // METADATA_BLOCK_PICTURE
      try {
        let p = 4; // skip picture type
        const mimeLen = block.readUInt32BE(p);
        p += 4 + mimeLen;
        const descLen = block.readUInt32BE(p);
        p += 4 + descLen + 16; // skip width, height, depth, colors
        if (p + 4 <= block.length) {
          const dataLen = block.readUInt32BE(p);
          p += 4;
          const imgSlice = block.subarray(p, Math.min(block.length, p + dataLen));
          const mime = detectImageMimeFromBuffer(imgSlice);
          if (mime) {
            result.coverBuffer = Buffer.from(imgSlice);
            result.coverMime = mime;
          }
        }
      } catch {
        // Ignore malformed picture block
      }
    }

    offset = blockStart + blockSize;
    if (isLast) break;
  }

  return result;
}

function parseMp4Covr(buffer: Buffer): ExtractedAudioMeta {
  const result: ExtractedAudioMeta = {};
  let searchFrom = 0;
  while (searchFrom < buffer.length) {
    const covrIdx = buffer.indexOf('covr', searchFrom, 'ascii');
    if (covrIdx < 4 || covrIdx + 24 >= buffer.length) break;
    const covrSize = buffer.readUInt32BE(covrIdx - 4);
    const covrEnd =
      covrSize >= 16 && covrIdx - 4 + covrSize <= buffer.length
        ? covrIdx - 4 + covrSize
        : buffer.length;
    const dataIdx = buffer.indexOf('data', covrIdx, 'ascii');
    if (dataIdx >= 4 && dataIdx + 12 < covrEnd) {
      const dataSize = buffer.readUInt32BE(dataIdx - 4);
      const imgStart = dataIdx + 12;
      const imgEnd = Math.min(covrEnd, dataIdx - 4 + dataSize);
      const imgSlice = buffer.subarray(imgStart, imgEnd);
      let mime = detectImageMimeFromBuffer(imgSlice);
      let finalSlice = imgSlice;
      if (!mime) {
        for (let k = 0; k + 12 < Math.min(imgSlice.length, 64); k += 1) {
          const probe = detectImageMimeFromBuffer(imgSlice.subarray(k));
          if (probe) {
            mime = probe;
            finalSlice = imgSlice.subarray(k);
            break;
          }
        }
      }
      if (mime) {
        result.coverBuffer = Buffer.from(finalSlice);
        result.coverMime = mime;
        break;
      }
    }
    searchFrom = covrIdx + 4;
  }
  return result;
}

export function extractAudioMetadata(
  buffer: Buffer,
  fileName: string,
  totalFileSize?: number,
  durationSec?: number
): ExtractedAudioMeta {
  const ext = fileName.split('.').pop()?.toLowerCase() || '';
  let result: ExtractedAudioMeta = {};
  if (ext === 'flac' || (buffer.length >= 4 && buffer.toString('ascii', 0, 4) === 'fLaC')) {
    result = parseFlac(buffer);
  } else if (ext === 'm4a' || ext === 'mp4' || ext === 'aac' || ext === 'alac') {
    result = parseMp4Covr(buffer);
  } else if (buffer.length >= 10 && buffer.toString('ascii', 0, 3) === 'ID3') {
    result = parseId3v2(buffer);
  } else {
    const id3Offset = buffer.indexOf('ID3', 0, 'ascii');
    if (id3Offset >= 0 && id3Offset + 10 < buffer.length) {
      result = parseId3v2(buffer.subarray(id3Offset));
    }
  }

  const spec = parseAudioTechnicalSpec(
    new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength),
    fileName,
    totalFileSize || buffer.length,
    durationSec
  );
  if (spec.sampleRate) result.sampleRate = spec.sampleRate;
  if (spec.bitDepth) result.bitDepth = spec.bitDepth;
  if (spec.bitrateKbps) result.bitrateKbps = spec.bitrateKbps;
  if (spec.isLossless !== undefined) result.isLossless = spec.isLossless;
  if (spec.durationSec) result.durationSec = spec.durationSec;

  return result;
}

export async function lookupOnlineCoverUrl(title: string, artist: string): Promise<string | undefined> {
  const cleanTitle = title.replace(/\([^)]*\)/g, '').trim();
  const cleanArtist =
    artist && !['Nghệ sĩ cá nhân', 'Nghệ sĩ chưa rõ', 'TTPod Studio'].includes(artist)
      ? artist.trim()
      : '';

  const query = [cleanArtist, cleanTitle].filter(Boolean).join(' ').trim();
  if (!query || query.length < 2) return undefined;

  try {
    const url = new URL('https://itunes.apple.com/search');
    url.searchParams.set('term', query);
    url.searchParams.set('media', 'music');
    url.searchParams.set('entity', 'song');
    url.searchParams.set('limit', '1');

    const res = await fetch(url.toString(), {
      signal: AbortSignal.timeout(2500),
    });
    if (!res.ok) return undefined;

    const data = (await res.json()) as {
      results?: Array<{ artworkUrl100?: string }>;
    };
    const rawArt = data.results?.[0]?.artworkUrl100;
    if (!rawArt) return undefined;

    const parsed = new URL(rawArt);
    if (parsed.protocol !== 'https:' || !parsed.hostname.endsWith('mzstatic.com')) {
      return undefined;
    }

    // Upgrade 100x100 thumbnail to crisp 600x600 artwork
    return rawArt.replace('100x100bb', '600x600bb');
  } catch {
    return undefined;
  }
}

export function generateDeterministicCoverSvg(title: string, artist: string): string {
  const hash = crypto.createHash('md5').update(`${title}:${artist}`).digest();
  const hue = (hash[0] % 40) + 195; // serene sky/ocean blue spectrum
  const initial = (title.trim()[0] || 'T').toUpperCase();
  const safeTitle = title.replace(/[<>&"']/g, '').slice(0, 26);
  const safeArtist = artist.replace(/[<>&"']/g, '').slice(0, 24);

  return `data:image/svg+xml;utf8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400">
      <defs>
        <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#f8fafc"/>
          <stop offset="100%" stop-color="hsl(${hue}, 65%, 92%)"/>
        </linearGradient>
      </defs>
      <rect width="400" height="400" fill="url(#g)"/>
      <circle cx="200" cy="182" r="96" fill="none" stroke="hsl(${hue}, 70%, 50%)" stroke-opacity="0.22" stroke-width="2"/>
      <circle cx="200" cy="182" r="64" fill="none" stroke="hsl(${hue}, 70%, 50%)" stroke-opacity="0.16" stroke-width="1.5"/>
      <text x="200" y="205" text-anchor="middle" font-family="system-ui, sans-serif" font-size="68" font-weight="700" fill="hsl(${hue}, 75%, 38%)">${initial}</text>
      <text x="200" y="328" text-anchor="middle" font-family="system-ui, sans-serif" font-size="20" font-weight="600" fill="#0f172a">${safeTitle}</text>
      <text x="200" y="356" text-anchor="middle" font-family="system-ui, sans-serif" font-size="14" fill="#64748b">${safeArtist}</text>
    </svg>`
  )}`;
}
