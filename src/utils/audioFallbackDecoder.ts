import type { Track } from '../types/music';

const MIME_CANONICAL_MAP: Record<string, string> = {
  'audio/x-m4a': 'audio/mp4',
  'audio/m4a': 'audio/mp4',
  'audio/mp4a-latm': 'audio/mp4',
  'audio/x-mp4': 'audio/mp4',
  'audio/x-aac': 'audio/aac',
  'audio/aacp': 'audio/aac',
  'audio/x-flac': 'audio/flac',
  'audio/x-wav': 'audio/wav',
  'audio/wave': 'audio/wav',
  'audio/vnd.wave': 'audio/wav',
  'audio/mp3': 'audio/mpeg',
  'audio/x-mp3': 'audio/mpeg',
  'audio/x-mpeg': 'audio/mpeg',
  'audio/x-ogg': 'audio/ogg',
  'application/ogg': 'audio/ogg',
  'audio/x-aiff': 'audio/aiff',
};

const EXT_TO_CANONICAL_MIME: Record<string, string> = {
  mp3: 'audio/mpeg',
  flac: 'audio/flac',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  opus: 'audio/ogg',
  m4a: 'audio/mp4',
  mp4: 'audio/mp4',
  alac: 'audio/mp4',
  aac: 'audio/aac',
  webm: 'audio/webm',
  aiff: 'audio/aiff',
  aif: 'audio/aiff',
};

export function normalizeCanonicalAudioMime(rawMime?: string, fileName?: string, format?: string): string {
  const clean = (rawMime || '').split(';')[0].trim().toLowerCase();
  if (clean && MIME_CANONICAL_MAP[clean]) {
    return MIME_CANONICAL_MAP[clean];
  }
  if (clean && (clean.startsWith('audio/') || clean === 'video/mp4' || clean === 'video/webm')) {
    return clean;
  }
  const ext = (fileName?.split('.').pop() || format || '').toLowerCase().trim();
  return EXT_TO_CANONICAL_MIME[ext] || 'audio/mpeg';
}

function isLikelyMp3Sync(bytes: Uint8Array, offset: number): boolean {
  if (offset + 4 > bytes.length) return false;
  if (bytes[offset] !== 0xff || (bytes[offset + 1] & 0xe0) !== 0xe0) return false;
  const ver = (bytes[offset + 1] >> 3) & 0x03;
  const layer = (bytes[offset + 1] >> 1) & 0x03;
  const br = (bytes[offset + 2] >> 4) & 0x0f;
  const sr = (bytes[offset + 2] >> 2) & 0x03;
  // ADTS AAC has layer === 0; MP3/MP2/MP1 has layer !== 0
  return ver !== 1 && layer !== 0 && br !== 0 && br !== 15 && sr !== 3;
}

function isLikelyAdtsSync(bytes: Uint8Array, offset: number): boolean {
  if (offset + 7 > bytes.length) return false;
  if (bytes[offset] !== 0xff || (bytes[offset + 1] & 0xf6) !== 0xf0) return false;
  const srIdx = (bytes[offset + 2] >> 2) & 0x0f;
  return srIdx < 13;
}

export function sniffAudioMimeFromBytes(bytes: Uint8Array): string | null {
  if (!bytes || bytes.length < 4) return null;

  let start = 0;
  // Skip ID3v2 header if present
  if (bytes.length >= 10 && bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) {
    const tagSize =
      ((bytes[6] & 0x7f) << 21) |
      ((bytes[7] & 0x7f) << 14) |
      ((bytes[8] & 0x7f) << 7) |
      (bytes[9] & 0x7f);
    const payloadOffset = 10 + tagSize;
    if (payloadOffset + 4 <= bytes.length) {
      start = payloadOffset;
    } else {
      // Truncated probe with ID3v2 header — check if embedded FLAC or MP3/AAC
      if (bytes.length > 16) {
        return 'audio/mpeg';
      }
    }
  }

  // fLaC
  if (
    start + 4 <= bytes.length &&
    bytes[start] === 0x66 &&
    bytes[start + 1] === 0x4c &&
    bytes[start + 2] === 0x61 &&
    bytes[start + 3] === 0x43
  ) {
    return 'audio/flac';
  }

  // OggS
  if (
    start + 4 <= bytes.length &&
    bytes[start] === 0x4f &&
    bytes[start + 1] === 0x67 &&
    bytes[start + 2] === 0x67 &&
    bytes[start + 3] === 0x53
  ) {
    return 'audio/ogg';
  }

  // RIFF....WAVE
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x41 &&
    bytes[10] === 0x56 &&
    bytes[11] === 0x45
  ) {
    return 'audio/wav';
  }

  // FORM....AIFF / AIFC
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x46 &&
    bytes[1] === 0x4f &&
    bytes[2] === 0x52 &&
    bytes[3] === 0x4d &&
    bytes[8] === 0x41 &&
    bytes[9] === 0x49 &&
    bytes[10] === 0x46
  ) {
    return 'audio/aiff';
  }

  // EBML / WebM / Matroska
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) {
    return 'audio/webm';
  }

  // ISO BMFF / MP4 / M4A ('ftyp', 'moov', 'mdat', 'free', 'wide', 'skip')
  if (bytes.length >= 12) {
    const boxType = String.fromCharCode(bytes[4], bytes[5], bytes[6], bytes[7]);
    if (
      boxType === 'ftyp' ||
      boxType === 'moov' ||
      boxType === 'mdat' ||
      boxType === 'free' ||
      boxType === 'wide' ||
      boxType === 'skip'
    ) {
      return 'audio/mp4';
    }
  }

  // ADTS AAC vs MP3 frame scan
  const scanLimit = Math.min(bytes.length - 7, start + 2048);
  for (let i = start; i <= scanLimit; i += 1) {
    if (isLikelyAdtsSync(bytes, i)) return 'audio/aac';
    if (isLikelyMp3Sync(bytes, i)) return 'audio/mpeg';
  }

  if (bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) {
    return 'audio/mpeg';
  }

  return null;
}

export interface Mp4InspectionResult {
  isMp4: boolean;
  isAlac: boolean;
  isDrmProtected: boolean;
  hasVideoTrack: boolean;
  codecTag?: string;
}

function readU16BE(b: Uint8Array, i: number): number {
  return (b[i] << 8) | b[i + 1];
}

function readU32BE(b: Uint8Array, i: number): number {
  return ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
}

function readAscii(b: Uint8Array, start: number, len: number): string {
  let out = '';
  for (let i = 0; i < len && start + i < b.length; i += 1) {
    out += String.fromCharCode(b[start + i]);
  }
  return out;
}

function containsAscii(b: Uint8Array, needle: string): boolean {
  const nLen = needle.length;
  if (nLen === 0 || b.length < nLen) return false;
  const first = needle.charCodeAt(0);
  outer: for (let i = 0; i <= b.length - nLen; i += 1) {
    if (b[i] !== first) continue;
    for (let j = 1; j < nLen; j += 1) {
      if (b[i + j] !== needle.charCodeAt(j)) continue outer;
    }
    return true;
  }
  return false;
}

export async function inspectMp4Blob(blob: Blob): Promise<Mp4InspectionResult> {
  const result: Mp4InspectionResult = {
    isMp4: false,
    isAlac: false,
    isDrmProtected: false,
    hasVideoTrack: false,
  };
  if (!blob || blob.size < 16) return result;

  try {
    const headLen = Math.min(blob.size, 524288);
    const headBytes = new Uint8Array(await blob.slice(0, headLen).arrayBuffer());
    const box4 = readAscii(headBytes, 4, 4);
    if (
      box4 !== 'ftyp' &&
      box4 !== 'moov' &&
      box4 !== 'mdat' &&
      box4 !== 'free' &&
      box4 !== 'wide' &&
      box4 !== 'skip'
    ) {
      return result;
    }
    result.isMp4 = true;

    const inspectChunk = (chunk: Uint8Array) => {
      if (containsAscii(chunk, 'alac')) {
        result.isAlac = true;
        result.codecTag = 'alac';
      }
      if (containsAscii(chunk, 'drms') || containsAscii(chunk, 'enca') || containsAscii(chunk, 'sinf')) {
        result.isDrmProtected = true;
      }
      if (
        containsAscii(chunk, 'avc1') ||
        containsAscii(chunk, 'hvc1') ||
        containsAscii(chunk, 'hev1') ||
        containsAscii(chunk, 'mp4v') ||
        containsAscii(chunk, 'vp09') ||
        containsAscii(chunk, 'av01')
      ) {
        result.hasVideoTrack = true;
      }
      if (!result.codecTag) {
        if (containsAscii(chunk, 'mp4a')) result.codecTag = 'mp4a';
        else if (containsAscii(chunk, 'ac-3')) result.codecTag = 'ac-3';
        else if (containsAscii(chunk, 'ec-3')) result.codecTag = 'ec-3';
        else if (containsAscii(chunk, 'Opus')) result.codecTag = 'Opus';
        else if (containsAscii(chunk, 'fLaC')) result.codecTag = 'fLaC';
      }
    };

    inspectChunk(headBytes);

    if ((!result.isAlac || !result.codecTag) && blob.size > headLen) {
      const tailLen = Math.min(blob.size - headLen, 1048576);
      const tailBytes = new Uint8Array(
        await blob.slice(blob.size - tailLen, blob.size).arrayBuffer()
      );
      inspectChunk(tailBytes);
    }
  } catch {
    // Ignore inspection error
  }

  return result;
}

export async function getAlternativeMimeCandidatesForBlob(
  blob: Blob,
  track: Track
): Promise<string[]> {
  const candidates: string[] = [];
  const pushUnique = (mime: string | null | undefined) => {
    const clean = (mime || '').split(';')[0].trim().toLowerCase();
    if (!clean || candidates.includes(clean)) return;
    candidates.push(clean);
  };

  try {
    const probeLen = Math.min(blob.size, 4096);
    const probe = new Uint8Array(await blob.slice(0, probeLen).arrayBuffer());
    const sniffed = sniffAudioMimeFromBytes(probe);
    if (sniffed) pushUnique(sniffed);
  } catch {
    // Ignore probe error
  }

  const ext = (track.fileName?.split('.').pop() || track.format || '').toLowerCase().trim();
  const currentType = (blob.type || '').toLowerCase().trim();

  if (ext === 'm4a' || ext === 'mp4' || ext === 'alac' || currentType.includes('mp4') || currentType.includes('m4a')) {
    pushUnique('audio/mp4');
    pushUnique('video/mp4');
    pushUnique('audio/aac');
    pushUnique('audio/mpeg');
  } else {
    pushUnique(normalizeCanonicalAudioMime(currentType, track.fileName, track.format));
    pushUnique('audio/mp4');
    pushUnique('audio/mpeg');
    pushUnique('audio/aac');
  }

  return candidates.filter((m) => m !== currentType);
}

// ---------------- Pure TypeScript ALAC-in-M4A -> PCM WAV Decoder ----------------

interface AlacConfig {
  frameLength: number;
  compatibleVersion: number;
  bitDepth: number;
  pb: number;
  mb: number;
  kb: number;
  numChannels: number;
  maxRun: number;
  maxFrameBytes: number;
  avgBitRate: number;
  sampleRate: number;
}

interface Mp4AlacInfo {
  config: AlacConfig;
  samples: Array<{ offset: number; size: number }>;
}

function readBoxHeader(bytes: Uint8Array, offset: number, limit: number): {
  type: string;
  size: number;
  headerSize: number;
  end: number;
} | null {
  if (offset + 8 > limit) return null;
  let size = readU32BE(bytes, offset);
  const type = readAscii(bytes, offset + 4, 4);
  let headerSize = 8;
  if (size === 1) {
    if (offset + 16 > limit) return null;
    const hi = readU32BE(bytes, offset + 8);
    const lo = readU32BE(bytes, offset + 12);
    size = hi * 0x100000000 + lo;
    headerSize = 16;
  } else if (size === 0) {
    size = limit - offset;
  }
  if (size < headerSize) return null;
  const end = Math.min(limit, offset + size);
  return { type, size, headerSize, end };
}

function findChildBoxes(
  bytes: Uint8Array,
  start: number,
  end: number,
  targetType: string
): Array<{ start: number; end: number; headerSize: number }> {
  const out: Array<{ start: number; end: number; headerSize: number }> = [];
  let cursor = start;
  while (cursor + 8 <= end) {
    const hdr = readBoxHeader(bytes, cursor, end);
    if (!hdr) break;
    if (hdr.type === targetType) {
      out.push({ start: cursor, end: hdr.end, headerSize: hdr.headerSize });
    }
    if (hdr.end <= cursor) break;
    cursor = hdr.end;
  }
  return out;
}

function parseAlacSpecificConfigFromStsd(bytes: Uint8Array, stsdStart: number, stsdEnd: number): AlacConfig | null {
  let cursor = stsdStart + 16; // skip box(8) + version/flags(4) + entry_count(4)
  while (cursor + 8 <= stsdEnd) {
    const entryHdr = readBoxHeader(bytes, cursor, stsdEnd);
    if (!entryHdr) break;
    if (entryHdr.type === 'alac' && cursor + 36 <= entryHdr.end) {
      // Search child boxes after standard 36-byte AudioSampleEntry
      let inner = cursor + 36;
      while (inner + 8 <= entryHdr.end) {
        const innerHdr = readBoxHeader(bytes, inner, entryHdr.end);
        if (!innerHdr) break;
        if (innerHdr.type === 'alac' && inner + innerHdr.headerSize + 28 <= innerHdr.end) {
          const cfgStart = inner + innerHdr.headerSize + 4; // skip version/flags(4)
          return {
            frameLength: readU32BE(bytes, cfgStart),
            compatibleVersion: bytes[cfgStart + 4],
            bitDepth: bytes[cfgStart + 5],
            pb: bytes[cfgStart + 6],
            mb: bytes[cfgStart + 7],
            kb: bytes[cfgStart + 8],
            numChannels: bytes[cfgStart + 9],
            maxRun: readU16BE(bytes, cfgStart + 10),
            maxFrameBytes: readU32BE(bytes, cfgStart + 12),
            avgBitRate: readU32BE(bytes, cfgStart + 16),
            sampleRate: readU32BE(bytes, cfgStart + 20),
          };
        }
        if (innerHdr.end <= inner) break;
        inner = innerHdr.end;
      }
      // Fallback: search 'alac' signature inside entry
      for (let p = cursor + 28; p + 32 <= entryHdr.end; p += 1) {
        if (
          bytes[p] === 0x61 &&
          bytes[p + 1] === 0x6c &&
          bytes[p + 2] === 0x61 &&
          bytes[p + 3] === 0x63
        ) {
          const cfgStart = p + 8;
          if (cfgStart + 24 <= entryHdr.end) {
            const bitDepth = bytes[cfgStart + 5];
            const numChannels = bytes[cfgStart + 9];
            const sampleRate = readU32BE(bytes, cfgStart + 20);
            if (
              (bitDepth === 16 || bitDepth === 20 || bitDepth === 24 || bitDepth === 32) &&
              numChannels >= 1 &&
              numChannels <= 2 &&
              sampleRate >= 8000 &&
              sampleRate <= 384000
            ) {
              return {
                frameLength: readU32BE(bytes, cfgStart),
                compatibleVersion: bytes[cfgStart + 4],
                bitDepth,
                pb: bytes[cfgStart + 6],
                mb: bytes[cfgStart + 7],
                kb: bytes[cfgStart + 8],
                numChannels,
                maxRun: readU16BE(bytes, cfgStart + 10),
                maxFrameBytes: readU32BE(bytes, cfgStart + 12),
                avgBitRate: readU32BE(bytes, cfgStart + 16),
                sampleRate,
              };
            }
          }
        }
      }
    }
    if (entryHdr.end <= cursor) break;
    cursor = entryHdr.end;
  }
  return null;
}

function parseMp4AlacInfo(bytes: Uint8Array): Mp4AlacInfo | null {
  const moovs = findChildBoxes(bytes, 0, bytes.length, 'moov');
  if (moovs.length === 0) return null;
  const moov = moovs[0];
  const traks = findChildBoxes(bytes, moov.start + moov.headerSize, moov.end, 'trak');

  for (const trak of traks) {
    const mdias = findChildBoxes(bytes, trak.start + trak.headerSize, trak.end, 'mdia');
    for (const mdia of mdias) {
      const minfs = findChildBoxes(bytes, mdia.start + mdia.headerSize, mdia.end, 'minf');
      for (const minf of minfs) {
        const stbls = findChildBoxes(bytes, minf.start + minf.headerSize, minf.end, 'stbl');
        for (const stbl of stbls) {
          const stblStart = stbl.start + stbl.headerSize;
          const stsd = findChildBoxes(bytes, stblStart, stbl.end, 'stsd')[0];
          if (!stsd) continue;
          const config = parseAlacSpecificConfigFromStsd(bytes, stsd.start, stsd.end);
          if (!config) continue;

          const stsz = findChildBoxes(bytes, stblStart, stbl.end, 'stsz')[0];
          const stsc = findChildBoxes(bytes, stblStart, stbl.end, 'stsc')[0];
          const stco = findChildBoxes(bytes, stblStart, stbl.end, 'stco')[0];
          const co64 = findChildBoxes(bytes, stblStart, stbl.end, 'co64')[0];
          if (!stsz || !stsc || (!stco && !co64)) continue;

          // Parse stsz
          const fixedSize = readU32BE(bytes, stsz.start + stsz.headerSize + 4);
          const sampleCount = readU32BE(bytes, stsz.start + stsz.headerSize + 8);
          const sampleSizes = new Uint32Array(sampleCount);
          if (fixedSize > 0) {
            sampleSizes.fill(fixedSize);
          } else {
            let p = stsz.start + stsz.headerSize + 12;
            for (let i = 0; i < sampleCount && p + 4 <= stsz.end; i += 1) {
              sampleSizes[i] = readU32BE(bytes, p);
              p += 4;
            }
          }

          // Parse chunk offsets (stco or co64)
          const chunkOffsets: number[] = [];
          if (stco) {
            const count = readU32BE(bytes, stco.start + stco.headerSize + 4);
            let p = stco.start + stco.headerSize + 8;
            for (let i = 0; i < count && p + 4 <= stco.end; i += 1) {
              chunkOffsets.push(readU32BE(bytes, p));
              p += 4;
            }
          } else if (co64) {
            const count = readU32BE(bytes, co64.start + co64.headerSize + 4);
            let p = co64.start + co64.headerSize + 8;
            for (let i = 0; i < count && p + 8 <= co64.end; i += 1) {
              const hi = readU32BE(bytes, p);
              const lo = readU32BE(bytes, p + 4);
              chunkOffsets.push(hi * 0x100000000 + lo);
              p += 8;
            }
          }

          // Parse stsc
          const stscEntries: Array<{ firstChunk: number; samplesPerChunk: number }> = [];
          const stscCount = readU32BE(bytes, stsc.start + stsc.headerSize + 4);
          let sp = stsc.start + stsc.headerSize + 8;
          for (let i = 0; i < stscCount && sp + 12 <= stsc.end; i += 1) {
            stscEntries.push({
              firstChunk: readU32BE(bytes, sp),
              samplesPerChunk: readU32BE(bytes, sp + 4),
            });
            sp += 12;
          }

          const samples: Array<{ offset: number; size: number }> = [];
          let sampleIdx = 0;
          for (let chunkIdx = 0; chunkIdx < chunkOffsets.length && sampleIdx < sampleCount; chunkIdx += 1) {
            const chunkNum1Based = chunkIdx + 1;
            let spc = 1;
            for (let e = stscEntries.length - 1; e >= 0; e -= 1) {
              if (chunkNum1Based >= stscEntries[e].firstChunk) {
                spc = stscEntries[e].samplesPerChunk;
                break;
              }
            }
            let offset = chunkOffsets[chunkIdx];
            for (let j = 0; j < spc && sampleIdx < sampleCount; j += 1) {
              const size = sampleSizes[sampleIdx];
              samples.push({ offset, size });
              offset += size;
              sampleIdx += 1;
            }
          }

          if (samples.length > 0) {
            return { config, samples };
          }
        }
      }
    }
  }

  return null;
}

class AlacBitReader {
  private bytes: Uint8Array;
  private bitPos: number;
  private totalBits: number;

  constructor(bytes: Uint8Array, startByte = 0, byteLen = bytes.length - startByte) {
    this.bytes = bytes;
    this.bitPos = startByte * 8;
    this.totalBits = Math.min(bytes.length, startByte + byteLen) * 8;
  }

  peek(n: number): number {
    if (n <= 0) return 0;
    let val = 0;
    for (let i = 0; i < n; i += 1) {
      const pos = this.bitPos + i;
      const bit = pos < this.totalBits ? (this.bytes[pos >>> 3] >>> (7 - (pos & 7))) & 1 : 0;
      val = (val << 1) | bit;
    }
    return val >>> 0;
  }

  advance(n: number): void {
    this.bitPos = Math.min(this.totalBits, this.bitPos + n);
  }

  read(n: number): number {
    if (n <= 0) return 0;
    if (n > 24) {
      const hi = this.read(n - 16);
      const lo = this.read(16);
      return ((hi << 16) | lo) >>> 0;
    }
    const v = this.peek(n);
    this.advance(n);
    return v;
  }

  readSigned(n: number): number {
    const v = this.read(n) | 0;
    const shift = 32 - n;
    return (v << shift) >> shift;
  }

  readOneBit(): number {
    if (this.bitPos >= this.totalBits) return 0;
    const bit = (this.bytes[this.bitPos >>> 3] >>> (7 - (this.bitPos & 7))) & 1;
    this.bitPos += 1;
    return bit;
  }

  byteAlign(): void {
    const rem = this.bitPos & 7;
    if (rem !== 0) {
      this.bitPos = Math.min(this.totalBits, this.bitPos + (8 - rem));
    }
  }
}

const QBSHIFT = 9;
const MMULSHIFT = 2;
const MDENSHIFT = QBSHIFT - MMULSHIFT - 1; // 6
const MOFF = 1 << (MDENSHIFT - 2); // 16
const BITOFF = 24;
const MAX_PREFIX_32 = 9;
const MAX_PREFIX_16 = 9;
const MAX_DATATYPE_BITS_16 = 16;
const N_MAX_MEAN_CLAMP = 0xffff;
const N_MEAN_CLAMP_VAL = 0xffff;

function lg3a(x: number): number {
  return 31 - Math.clz32((x + 3) >>> 0);
}

function lead(m: number): number {
  return Math.clz32(m >>> 0);
}

function dynGet16Bit(reader: AlacBitReader, m: number, k: number): number {
  let prefix = 0;
  while (prefix < MAX_PREFIX_16) {
    if (reader.readOneBit() === 0) break;
    prefix += 1;
  }
  if (prefix >= MAX_PREFIX_16) {
    return reader.read(MAX_DATATYPE_BITS_16);
  }
  let result = prefix;
  if (m !== 1) {
    const de = reader.peek(k);
    if (de < 2) {
      reader.advance(k - 1);
      result = result * m;
    } else {
      reader.advance(k);
      result = result * m + (de - 1);
    }
  }
  return result >>> 0;
}

function dynGet32Bit(reader: AlacBitReader, m: number, k: number, maxBits: number): number {
  let prefix = 0;
  while (prefix < MAX_PREFIX_32) {
    if (reader.readOneBit() === 0) break;
    prefix += 1;
  }
  if (prefix >= MAX_PREFIX_32) {
    return reader.read(maxBits);
  }
  let result = prefix;
  if (m !== 1) {
    const de = reader.peek(k);
    if (de < 2) {
      reader.advance(k - 1);
      result = result * m;
    } else {
      reader.advance(k);
      result = result * m + (de - 1);
    }
  }
  return result >>> 0;
}

function dynDecomp(
  reader: AlacBitReader,
  mb0: number,
  pb: number,
  kb: number,
  out: Int32Array,
  numSamples: number,
  bitSize: number
): void {
  let mb = mb0 >>> 0;
  let zmode = 0;
  let c = 0;

  while (c < numSamples) {
    let k = lg3a(mb >>> QBSHIFT);
    if (k > kb) k = kb;
    const m = (1 << k) - 1;

    const raw = dynGet32Bit(reader, m, k, bitSize);
    const n = (raw + zmode) >>> 0;
    zmode = 0;

    // Unsigned residual -> signed two's-complement zig-zag
    const signedVal = (n & 1) !== 0 ? -((n + 1) >>> 1) : (n >>> 1);
    out[c] = signedVal | 0;
    c += 1;

    if (n > N_MAX_MEAN_CLAMP) {
      mb = N_MEAN_CLAMP_VAL;
    } else {
      mb = (pb * n + mb - ((pb * mb) >> QBSHIFT)) >>> 0;
    }

    if (mb < 128 && c < numSamples) {
      zmode = 1;
      let zk = lead(mb) - BITOFF + ((mb + MOFF) >> MDENSHIFT);
      if (zk < 1) zk = 1;
      if (zk > 16) zk = 16;
      const zm = (1 << zk) - 1;
      const nz = dynGet16Bit(reader, zm, zk);
      const count = Math.min(nz, numSamples - c);
      for (let j = 0; j < count; j += 1) {
        out[c] = 0;
        c += 1;
      }
      if (nz >= 65535) {
        zmode = 0;
      }
      mb = 0;
    }
  }
}

function signOfInt(v: number): number {
  return v > 0 ? 1 : v < 0 ? -1 : 0;
}

function unpcBlock(
  pc1: Int32Array,
  out: Int32Array,
  num: number,
  coefsIn: Int16Array | null,
  numActive: number,
  chanBits: number,
  denShift: number
): void {
  const chanshift = 32 - chanBits;

  if (numActive === 0) {
    for (let i = 0; i < num; i += 1) {
      out[i] = (pc1[i] << chanshift) >> chanshift;
    }
    return;
  }

  if (numActive === 31) {
    let prev = pc1[0] | 0;
    out[0] = prev;
    for (let i = 1; i < num; i += 1) {
      const del = (pc1[i] + prev) | 0;
      prev = (del << chanshift) >> chanshift;
      out[i] = prev;
    }
    return;
  }

  if (!coefsIn) return;
  const coefs = new Int16Array(coefsIn);
  const denHalf = denShift > 0 ? 1 << (denShift - 1) : 0;

  out[0] = (pc1[0] << chanshift) >> chanshift;
  const warmEnd = Math.min(numActive, num - 1);
  for (let i = 1; i <= warmEnd; i += 1) {
    const del = (pc1[i] + out[i - 1]) | 0;
    out[i] = (del << chanshift) >> chanshift;
  }

  for (let i = numActive + 1; i < num; i += 1) {
    const top = out[i - 1 - numActive];
    let sum1 = denHalf;
    for (let j = 0; j < numActive; j += 1) {
      const d = (out[i - 1 - j] - top) | 0;
      sum1 = (sum1 + Math.imul(coefs[j], d)) | 0;
    }

    let del = pc1[i] | 0;
    const val = (top + del + (sum1 >> denShift)) | 0;
    out[i] = (val << chanshift) >> chanshift;

    if (del > 0) {
      for (let j = numActive - 1; j >= 0 && del > 0; j -= 1) {
        const dd = (top - out[i - 1 - j]) | 0;
        const sgn = signOfInt(dd);
        coefs[j] = (coefs[j] - sgn) | 0;
        del = (del - Math.imul(numActive - j, (sgn * dd) >> denShift)) | 0;
      }
    } else if (del < 0) {
      for (let j = numActive - 1; j >= 0 && del < 0; j -= 1) {
        const dd = (top - out[i - 1 - j]) | 0;
        const sgn = signOfInt(dd);
        coefs[j] = (coefs[j] + sgn) | 0;
        del = (del + Math.imul(numActive - j, (sgn * dd) >> denShift)) | 0;
      }
    }
  }
}

export async function decodeAlacMp4ToWavBlob(blob: Blob): Promise<Blob | null> {
  if (!blob || blob.size < 64) return null;
  // Avoid huge multi-hundred-MB memory spikes on mobile browsers
  if (blob.size > 160 * 1024 * 1024) return null;

  try {
    const buffer = await blob.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    const info = parseMp4AlacInfo(bytes);
    if (!info) return null;

    const { config, samples } = info;
    if (config.numChannels < 1 || config.numChannels > 2 || config.sampleRate <= 0) {
      return null;
    }

    const outBitDepth = config.bitDepth === 24 ? 24 : config.bitDepth === 32 ? 24 : 16;
    const bytesPerSample = outBitDepth / 8;
    const channels = config.numChannels;
    const totalEstimatedSamples = samples.length * (config.frameLength || 4096);

    const chunks: Uint8Array[] = [];
    let totalFramesDecoded = 0;

    const maxFrameLen = Math.max(config.frameLength || 4096, 16384);
    const predU = new Int32Array(maxFrameLen);
    const predV = new Int32Array(maxFrameLen);
    const outU = new Int32Array(maxFrameLen);
    const outV = new Int32Array(maxFrameLen);
    const shiftU = new Int32Array(maxFrameLen);
    const shiftV = new Int32Array(maxFrameLen);

    for (let sIdx = 0; sIdx < samples.length; sIdx += 1) {
      const { offset, size } = samples[sIdx];
      if (offset < 0 || size <= 0 || offset + size > bytes.length) continue;

      const reader = new AlacBitReader(bytes, offset, size);
      let frameDecodedSamples = 0;
      const framePcm = new Uint8Array(maxFrameLen * channels * bytesPerSample);
      let pcmPos = 0;

      while (true) {
        const tag = reader.read(3);
        if (tag === 7) break; // ID_END

        if (tag === 0) {
          // ID_SCE (mono)
          reader.read(4); // elementInstanceTag
          reader.read(12); // unused
          const hasSize = reader.read(1);
          const bytesShifted = reader.read(2);
          const isUncompressed = reader.read(1);
          const shift = bytesShifted * 8;
          const numSamples = hasSize ? reader.read(32) : config.frameLength;
          if (numSamples <= 0 || numSamples > maxFrameLen) break;

          const chanBits = config.bitDepth - shift;
          if (isUncompressed) {
            for (let i = 0; i < numSamples; i += 1) {
              outU[i] = reader.readSigned(config.bitDepth);
            }
          } else {
            reader.read(8); // mixBits
            reader.read(8); // mixRes
            const modeU = reader.read(4);
            const denShiftU = reader.read(4);
            const pbFactorU = reader.read(3);
            const numU = reader.read(5);
            const coefsU = new Int16Array(numU);
            for (let k = 0; k < numU; k += 1) {
              coefsU[k] = reader.readSigned(16);
            }

            if (shift > 0) {
              for (let i = 0; i < numSamples; i += 1) {
                shiftU[i] = reader.read(shift);
              }
            }

            const agPb = Math.floor((config.pb * pbFactorU) / 4);
            dynDecomp(reader, config.mb, agPb, config.kb, predU, numSamples, chanBits);

            if (modeU === 0) {
              unpcBlock(predU, outU, numSamples, coefsU, numU, chanBits, denShiftU);
            } else {
              unpcBlock(predU, predU, numSamples, null, 31, chanBits, 0);
              unpcBlock(predU, outU, numSamples, coefsU, numU, chanBits, denShiftU);
            }

            if (shift > 0) {
              for (let i = 0; i < numSamples; i += 1) {
                outU[i] = (outU[i] << shift) | shiftU[i];
              }
            }
          }

          for (let i = 0; i < numSamples; i += 1) {
            const val = config.bitDepth === 32 ? outU[i] >> 8 : outU[i];
            if (bytesPerSample === 2) {
              const s = config.bitDepth === 20 ? val >> 4 : val;
              framePcm[pcmPos++] = s & 0xff;
              framePcm[pcmPos++] = (s >> 8) & 0xff;
            } else {
              framePcm[pcmPos++] = val & 0xff;
              framePcm[pcmPos++] = (val >> 8) & 0xff;
              framePcm[pcmPos++] = (val >> 16) & 0xff;
            }
            if (channels === 2) {
              if (bytesPerSample === 2) {
                const s = config.bitDepth === 20 ? val >> 4 : val;
                framePcm[pcmPos++] = s & 0xff;
                framePcm[pcmPos++] = (s >> 8) & 0xff;
              } else {
                framePcm[pcmPos++] = val & 0xff;
                framePcm[pcmPos++] = (val >> 8) & 0xff;
                framePcm[pcmPos++] = (val >> 16) & 0xff;
              }
            }
          }
          frameDecodedSamples += numSamples;
        } else if (tag === 1) {
          // ID_CPE (stereo)
          reader.read(4); // elementInstanceTag
          reader.read(12); // unused
          const hasSize = reader.read(1);
          const bytesShifted = reader.read(2);
          const isUncompressed = reader.read(1);
          const shift = bytesShifted * 8;
          const numSamples = hasSize ? reader.read(32) : config.frameLength;
          if (numSamples <= 0 || numSamples > maxFrameLen) break;

          if (isUncompressed) {
            for (let i = 0; i < numSamples; i += 1) {
              outU[i] = reader.readSigned(config.bitDepth);
              outV[i] = reader.readSigned(config.bitDepth);
            }
          } else {
            const mixBits = reader.read(8);
            const mixRes = reader.readSigned(8);

            const modeU = reader.read(4);
            const denShiftU = reader.read(4);
            const pbFactorU = reader.read(3);
            const numU = reader.read(5);
            const coefsU = new Int16Array(numU);
            for (let k = 0; k < numU; k += 1) {
              coefsU[k] = reader.readSigned(16);
            }

            const modeV = reader.read(4);
            const denShiftV = reader.read(4);
            const pbFactorV = reader.read(3);
            const numV = reader.read(5);
            const coefsV = new Int16Array(numV);
            for (let k = 0; k < numV; k += 1) {
              coefsV[k] = reader.readSigned(16);
            }

            if (shift > 0) {
              for (let i = 0; i < numSamples; i += 1) {
                shiftU[i] = reader.read(shift);
                shiftV[i] = reader.read(shift);
              }
            }

            const chanBits = config.bitDepth - shift + (mixRes !== 0 ? 1 : 0);

            dynDecomp(
              reader,
              config.mb,
              Math.floor((config.pb * pbFactorU) / 4),
              config.kb,
              predU,
              numSamples,
              chanBits
            );
            if (modeU === 0) {
              unpcBlock(predU, outU, numSamples, coefsU, numU, chanBits, denShiftU);
            } else {
              unpcBlock(predU, predU, numSamples, null, 31, chanBits, 0);
              unpcBlock(predU, outU, numSamples, coefsU, numU, chanBits, denShiftU);
            }

            dynDecomp(
              reader,
              config.mb,
              Math.floor((config.pb * pbFactorV) / 4),
              config.kb,
              predV,
              numSamples,
              chanBits
            );
            if (modeV === 0) {
              unpcBlock(predV, outV, numSamples, coefsV, numV, chanBits, denShiftV);
            } else {
              unpcBlock(predV, predV, numSamples, null, 31, chanBits, 0);
              unpcBlock(predV, outV, numSamples, coefsV, numV, chanBits, denShiftV);
            }

            if (mixRes !== 0) {
              for (let i = 0; i < numSamples; i += 1) {
                const u = outU[i];
                const v = outV[i];
                const l = (u + v - (Math.imul(mixRes, v) >> mixBits)) | 0;
                const r = (l - v) | 0;
                outU[i] = l;
                outV[i] = r;
              }
            }

            if (shift > 0) {
              for (let i = 0; i < numSamples; i += 1) {
                outU[i] = (outU[i] << shift) | shiftU[i];
                outV[i] = (outV[i] << shift) | shiftV[i];
              }
            }
          }

          for (let i = 0; i < numSamples; i += 1) {
            const l = config.bitDepth === 32 ? outU[i] >> 8 : outU[i];
            const r = config.bitDepth === 32 ? outV[i] >> 8 : outV[i];
            if (bytesPerSample === 2) {
              const ls = config.bitDepth === 20 ? l >> 4 : l;
              const rs = config.bitDepth === 20 ? r >> 4 : r;
              framePcm[pcmPos++] = ls & 0xff;
              framePcm[pcmPos++] = (ls >> 8) & 0xff;
              framePcm[pcmPos++] = rs & 0xff;
              framePcm[pcmPos++] = (rs >> 8) & 0xff;
            } else {
              framePcm[pcmPos++] = l & 0xff;
              framePcm[pcmPos++] = (l >> 8) & 0xff;
              framePcm[pcmPos++] = (l >> 16) & 0xff;
              framePcm[pcmPos++] = r & 0xff;
              framePcm[pcmPos++] = (r >> 8) & 0xff;
              framePcm[pcmPos++] = (r >> 16) & 0xff;
            }
          }
          frameDecodedSamples += numSamples;
        } else if (tag === 4) {
          // ID_DSE: data stream element
          reader.read(4); // elementInstanceTag
          const alignFlag = reader.read(1);
          let count = reader.read(8);
          if (count === 255) count += reader.read(8);
          if (alignFlag) reader.byteAlign();
          reader.advance(count * 8);
        } else if (tag === 6) {
          // ID_FIL: fill element
          let count = reader.read(4);
          if (count === 15) {
            count += reader.read(8) - 1;
          }
          reader.advance(count * 8);
        } else {
          break;
        }
      }

      if (pcmPos > 0) {
        chunks.push(framePcm.slice(0, pcmPos));
        totalFramesDecoded += frameDecodedSamples;
      }
    }

    if (totalFramesDecoded <= 0 || chunks.length === 0 || totalEstimatedSamples <= 0) {
      return null;
    }

    const dataByteLength = chunks.reduce((acc, c) => acc + c.byteLength, 0);
    const wavHeader = buildWavHeader(
      dataByteLength,
      channels,
      config.sampleRate,
      outBitDepth
    );
    return new Blob([wavHeader.buffer as ArrayBuffer, ...chunks.map((c) => c.buffer as ArrayBuffer)], {
      type: 'audio/wav',
    });
  } catch {
    return null;
  }
}

function buildWavHeader(
  dataByteLength: number,
  channels: number,
  sampleRate: number,
  bitsPerSample: number
): Uint8Array {
  const header = new ArrayBuffer(44);
  const view = new DataView(header);
  const blockAlign = channels * (bitsPerSample / 8);
  const byteRate = sampleRate * blockAlign;

  // RIFF
  view.setUint8(0, 0x52);
  view.setUint8(1, 0x49);
  view.setUint8(2, 0x46);
  view.setUint8(3, 0x46);
  view.setUint32(4, 36 + dataByteLength, true);
  // WAVE
  view.setUint8(8, 0x57);
  view.setUint8(9, 0x41);
  view.setUint8(10, 0x56);
  view.setUint8(11, 0x45);
  // fmt 
  view.setUint8(12, 0x66);
  view.setUint8(13, 0x6d);
  view.setUint8(14, 0x74);
  view.setUint8(15, 0x20);
  view.setUint32(16, 16, true); // PCM fmt chunk size
  view.setUint16(20, 1, true); // PCM format = 1
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  // data
  view.setUint8(36, 0x64);
  view.setUint8(37, 0x61);
  view.setUint8(38, 0x74);
  view.setUint8(39, 0x61);
  view.setUint32(40, dataByteLength, true);

  return new Uint8Array(header);
}

export async function transcodeBlobViaAudioContextToWav(blob: Blob): Promise<Blob | null> {
  if (!blob || blob.size <= 0 || blob.size > 120 * 1024 * 1024) return null;
  if (typeof window === 'undefined') return null;

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;

  let ctx: AudioContext | null = null;
  try {
    const rawBuf = await blob.arrayBuffer();
    ctx = new AudioCtx();
    const audioBuf = await ctx.decodeAudioData(rawBuf);
    const numChannels = Math.min(2, Math.max(1, audioBuf.numberOfChannels));
    const length = audioBuf.length;
    const sampleRate = audioBuf.sampleRate;
    if (!length || !sampleRate) return null;

    const dataByteLength = length * numChannels * 2;
    const wavHeader = buildWavHeader(dataByteLength, numChannels, sampleRate, 16);
    const pcmBytes = new Uint8Array(dataByteLength);
    const left = audioBuf.getChannelData(0);
    const right = numChannels > 1 ? audioBuf.getChannelData(1) : left;

    let pos = 0;
    for (let i = 0; i < length; i += 1) {
      const l = Math.max(-1, Math.min(1, left[i]));
      const ls = l < 0 ? Math.round(l * 32768) : Math.round(l * 32767);
      pcmBytes[pos++] = ls & 0xff;
      pcmBytes[pos++] = (ls >> 8) & 0xff;

      if (numChannels > 1) {
        const r = Math.max(-1, Math.min(1, right[i]));
        const rs = r < 0 ? Math.round(r * 32768) : Math.round(r * 32767);
        pcmBytes[pos++] = rs & 0xff;
        pcmBytes[pos++] = (rs >> 8) & 0xff;
      }
    }

    return new Blob([wavHeader.buffer as ArrayBuffer, pcmBytes.buffer as ArrayBuffer], {
      type: 'audio/wav',
    });
  } catch {
    return null;
  } finally {
    if (ctx && ctx.state !== 'closed') {
      ctx.close().catch(() => {});
    }
  }
}
