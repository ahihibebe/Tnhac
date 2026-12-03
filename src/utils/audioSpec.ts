export interface AudioTechnicalSpec {
  sampleRate?: number;
  bitDepth?: number;
  bitrateKbps?: number;
  channels?: number;
  isLossless?: boolean;
  durationSec?: number;
}

function readUInt16LE(b: Uint8Array, i: number): number {
  return b[i] | (b[i + 1] << 8);
}

function readUInt32LE(b: Uint8Array, i: number): number {
  return (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0;
}

function readUInt16BE(b: Uint8Array, i: number): number {
  return (b[i] << 8) | b[i + 1];
}

function readUInt32BE(b: Uint8Array, i: number): number {
  return ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
}

function asciiAt(b: Uint8Array, start: number, len: number): string {
  let out = '';
  for (let i = 0; i < len && start + i < b.length; i += 1) {
    out += String.fromCharCode(b[start + i]);
  }
  return out;
}

function findAscii(b: Uint8Array, needle: string, from = 0): number {
  const nLen = needle.length;
  if (nLen === 0 || b.length < nLen) return -1;
  const first = needle.charCodeAt(0);
  outer: for (let i = Math.max(0, from); i <= b.length - nLen; i += 1) {
    if (b[i] !== first) continue;
    for (let j = 1; j < nLen; j += 1) {
      if (b[i + j] !== needle.charCodeAt(j)) continue outer;
    }
    return i;
  }
  return -1;
}

function getId3v2EndOffset(bytes: Uint8Array): number {
  if (bytes.length < 10) return 0;
  if (bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) {
    const tagSize =
      ((bytes[6] & 0x7f) << 21) |
      ((bytes[7] & 0x7f) << 14) |
      ((bytes[8] & 0x7f) << 7) |
      (bytes[9] & 0x7f);
    return 10 + tagSize;
  }
  return 0;
}

function parseFlacSpec(bytes: Uint8Array, start: number, totalFileSize?: number): AudioTechnicalSpec | null {
  if (start + 42 > bytes.length) return null;
  if (asciiAt(bytes, start, 4) !== 'fLaC') return null;

  const blockType = bytes[start + 4] & 0x7f;
  if (blockType !== 0) return null;
  const s = start + 8; // STREAMINFO payload

  const sampleRate = (bytes[s + 10] << 12) | (bytes[s + 11] << 4) | (bytes[s + 12] >> 4);
  const channels = ((bytes[s + 12] & 0x0e) >> 1) + 1;
  const bitDepth = (((bytes[s + 12] & 0x01) << 4) | ((bytes[s + 13] & 0xf0) >> 4)) + 1;

  const totalSamplesHigh = bytes[s + 13] & 0x0f;
  const totalSamplesLow = readUInt32BE(bytes, s + 14);
  const totalSamples = totalSamplesHigh * 0x100000000 + totalSamplesLow;
  const durationSec = sampleRate > 0 && totalSamples > 0 ? totalSamples / sampleRate : undefined;

  let bitrateKbps: number | undefined;
  if (durationSec && durationSec > 0 && totalFileSize && totalFileSize > 0) {
    bitrateKbps = Math.round((totalFileSize * 8) / (durationSec * 1000));
  }

  return {
    sampleRate: sampleRate > 0 ? sampleRate : undefined,
    bitDepth: bitDepth >= 8 && bitDepth <= 64 ? bitDepth : undefined,
    channels,
    bitrateKbps,
    durationSec,
    isLossless: true,
  };
}

function parseWavSpec(bytes: Uint8Array): AudioTechnicalSpec | null {
  if (bytes.length < 36) return null;
  if (asciiAt(bytes, 0, 4) !== 'RIFF' || asciiAt(bytes, 8, 4) !== 'WAVE') return null;

  let offset = 12;
  let sampleRate: number | undefined;
  let bitDepth: number | undefined;
  let bitrateKbps: number | undefined;
  let channels: number | undefined;
  let isLossless = true;
  let byteRate = 0;
  let dataSize = 0;

  while (offset + 8 <= bytes.length) {
    const id = asciiAt(bytes, offset, 4);
    const size = readUInt32LE(bytes, offset + 4);
    const dataOffset = offset + 8;

    if (id === 'fmt ' && dataOffset + 16 <= bytes.length) {
      const audioFormat = readUInt16LE(bytes, dataOffset);
      channels = readUInt16LE(bytes, dataOffset + 2);
      sampleRate = readUInt32LE(bytes, dataOffset + 4);
      byteRate = readUInt32LE(bytes, dataOffset + 8);
      bitDepth = readUInt16LE(bytes, dataOffset + 14);

      if (audioFormat === 0xfffe && size >= 40 && dataOffset + 20 <= bytes.length) {
        const validBits = readUInt16LE(bytes, dataOffset + 18);
        if (validBits > 0) bitDepth = validBits;
      }
      isLossless = audioFormat === 1 || audioFormat === 3 || audioFormat === 0xfffe;
      if (byteRate > 0) {
        bitrateKbps = Math.round((byteRate * 8) / 1000);
      }
    } else if (id === 'data') {
      dataSize = size;
      break;
    }

    const padded = size + (size % 2);
    offset = dataOffset + padded;
  }

  if (!sampleRate) return null;
  const durationSec = byteRate > 0 && dataSize > 0 ? dataSize / byteRate : undefined;

  return {
    sampleRate,
    bitDepth: bitDepth && bitDepth > 0 ? bitDepth : undefined,
    bitrateKbps,
    channels,
    isLossless,
    durationSec,
  };
}

function parseAiffSpec(bytes: Uint8Array): AudioTechnicalSpec | null {
  if (bytes.length < 38) return null;
  const form = asciiAt(bytes, 0, 4);
  const kind = asciiAt(bytes, 8, 4);
  if (form !== 'FORM' || (kind !== 'AIFF' && kind !== 'AIFC')) return null;

  let offset = 12;
  while (offset + 8 <= bytes.length) {
    const id = asciiAt(bytes, offset, 4);
    const size = readUInt32BE(bytes, offset + 4);
    const dataOffset = offset + 8;
    if (id === 'COMM' && dataOffset + 18 <= bytes.length) {
      const channels = readUInt16BE(bytes, dataOffset);
      const numSampleFrames = readUInt32BE(bytes, dataOffset + 2);
      const bitDepth = readUInt16BE(bytes, dataOffset + 6);
      const exp = ((bytes[dataOffset + 8] & 0x7f) << 8) | bytes[dataOffset + 9];
      const mantHi = readUInt32BE(bytes, dataOffset + 10);
      const sampleRate = exp > 0 ? Math.round(mantHi * Math.pow(2, exp - 16383 - 31)) : 0;
      const durationSec = sampleRate > 0 && numSampleFrames > 0 ? numSampleFrames / sampleRate : undefined;
      return {
        sampleRate: sampleRate > 0 ? sampleRate : undefined,
        bitDepth: bitDepth > 0 ? bitDepth : undefined,
        channels,
        bitrateKbps:
          sampleRate > 0 && bitDepth > 0 && channels > 0
            ? Math.round((sampleRate * bitDepth * channels) / 1000)
            : undefined,
        durationSec,
        isLossless: true,
      };
    }
    offset = dataOffset + size + (size % 2);
  }
  return null;
}

function parseMp4Spec(bytes: Uint8Array): AudioTechnicalSpec | null {
  // Check for ALAC specific config box ('alac' + version/flags + 24-byte ALACSpecificConfig)
  let pos = 0;
  while (pos >= 0) {
    const idx = findAscii(bytes, 'alac', pos);
    if (idx < 0) break;
    if (idx + 32 <= bytes.length) {
      const compat = bytes[idx + 12];
      const bitDepth = bytes[idx + 13];
      const channels = bytes[idx + 17];
      const sampleRate = readUInt32BE(bytes, idx + 28);
      if (
        compat === 0 &&
        (bitDepth === 16 || bitDepth === 20 || bitDepth === 24 || bitDepth === 32) &&
        channels >= 1 &&
        channels <= 8 &&
        sampleRate >= 8000 &&
        sampleRate <= 384000
      ) {
        return {
          sampleRate,
          bitDepth,
          channels,
          isLossless: true,
        };
      }
    }
    pos = idx + 4;
  }

  // Fallback for AAC / mp4a audio sample entry
  const mp4aIdx = findAscii(bytes, 'mp4a', 0);
  if (mp4aIdx >= 0 && mp4aIdx + 32 <= bytes.length) {
    const channels = readUInt16BE(bytes, mp4aIdx + 20);
    const sampleSize = readUInt16BE(bytes, mp4aIdx + 22);
    const sampleRate = readUInt16BE(bytes, mp4aIdx + 28);
    if (sampleRate >= 8000 && sampleRate <= 192000) {
      return {
        sampleRate,
        bitDepth: sampleSize > 0 ? sampleSize : undefined,
        channels: channels > 0 && channels <= 8 ? channels : undefined,
        isLossless: false,
      };
    }
  }

  // Fallback to mdhd timescale
  const mdhdIdx = findAscii(bytes, 'mdhd', 0);
  if (mdhdIdx >= 0 && mdhdIdx + 20 <= bytes.length) {
    const version = bytes[mdhdIdx + 4];
    const tsOffset = version === 1 ? mdhdIdx + 24 : mdhdIdx + 16;
    if (tsOffset + 4 <= bytes.length) {
      const ts = readUInt32BE(bytes, tsOffset);
      if (ts >= 8000 && ts <= 384000) {
        return { sampleRate: ts };
      }
    }
  }

  return null;
}

function parseOggSpec(bytes: Uint8Array): AudioTechnicalSpec | null {
  if (bytes.length < 28 || asciiAt(bytes, 0, 4) !== 'OggS') return null;

  const opusIdx = findAscii(bytes, 'OpusHead', 0);
  if (opusIdx >= 0 && opusIdx + 16 <= bytes.length) {
    return {
      channels: bytes[opusIdx + 9],
      sampleRate: 48000,
      isLossless: false,
    };
  }

  const vorbisIdx = findAscii(bytes, 'vorbis', 0);
  if (vorbisIdx >= 1 && vorbisIdx + 24 <= bytes.length && bytes[vorbisIdx - 1] === 1) {
    const channels = bytes[vorbisIdx + 10];
    const sampleRate = readUInt32LE(bytes, vorbisIdx + 11);
    const nominalBitrate = readUInt32LE(bytes, vorbisIdx + 19);
    return {
      channels: channels > 0 && channels <= 8 ? channels : undefined,
      sampleRate: sampleRate >= 8000 && sampleRate <= 192000 ? sampleRate : undefined,
      bitrateKbps:
        nominalBitrate > 0 && nominalBitrate < 2000000
          ? Math.round(nominalBitrate / 1000)
          : undefined,
      isLossless: false,
    };
  }

  return null;
}

const MPEG1_L3_BITRATES = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0];
const MPEG2_L3_BITRATES = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0];
const MPEG1_SR = [44100, 48000, 32000, 0];
const MPEG2_SR = [22050, 24000, 16000, 0];
const MPEG25_SR = [11025, 12000, 8000, 0];

function parseMp3Spec(bytes: Uint8Array, start: number): AudioTechnicalSpec | null {
  const limit = Math.min(bytes.length - 4, start + 16384);
  for (let i = Math.max(0, start); i < limit; i += 1) {
    if (bytes[i] !== 0xff || (bytes[i + 1] & 0xe0) !== 0xe0) continue;

    const verBits = (bytes[i + 1] >> 3) & 0x03;
    const layerBits = (bytes[i + 1] >> 1) & 0x03;
    const bitrateIdx = (bytes[i + 2] >> 4) & 0x0f;
    const srIdx = (bytes[i + 2] >> 2) & 0x03;
    const chanMode = (bytes[i + 3] >> 6) & 0x03;

    if (verBits === 1 || layerBits === 0 || bitrateIdx === 0 || bitrateIdx === 15 || srIdx === 3) {
      continue;
    }

    const sampleRate =
      verBits === 3 ? MPEG1_SR[srIdx] : verBits === 2 ? MPEG2_SR[srIdx] : MPEG25_SR[srIdx];
    const bitrateKbps = verBits === 3 ? MPEG1_L3_BITRATES[bitrateIdx] : MPEG2_L3_BITRATES[bitrateIdx];
    if (!sampleRate || !bitrateKbps) continue;

    return {
      sampleRate,
      bitrateKbps,
      channels: chanMode === 3 ? 1 : 2,
      isLossless: false,
    };
  }
  return null;
}

export function parseAudioTechnicalSpec(
  bytes: Uint8Array,
  fileName: string,
  totalFileSize?: number,
  durationSec?: number
): AudioTechnicalSpec {
  const ext = fileName.split('.').pop()?.toLowerCase() || '';
  const id3End = getId3v2EndOffset(bytes);

  let spec: AudioTechnicalSpec | null = null;

  if (ext === 'flac' || (id3End < bytes.length && asciiAt(bytes, id3End, 4) === 'fLaC')) {
    spec = parseFlacSpec(bytes, id3End, totalFileSize) || parseFlacSpec(bytes, 0, totalFileSize);
  } else if (ext === 'wav' || asciiAt(bytes, 0, 4) === 'RIFF') {
    spec = parseWavSpec(bytes);
  } else if (ext === 'aiff' || ext === 'aif' || asciiAt(bytes, 0, 4) === 'FORM') {
    spec = parseAiffSpec(bytes);
  } else if (ext === 'm4a' || ext === 'mp4' || ext === 'aac' || ext === 'alac') {
    spec = parseMp4Spec(bytes);
  } else if (ext === 'ogg' || ext === 'opus' || asciiAt(bytes, 0, 4) === 'OggS') {
    spec = parseOggSpec(bytes);
  }

  if (!spec && (ext === 'mp3' || ext === 'aac' || id3End > 0)) {
    spec = parseMp3Spec(bytes, id3End);
  }

  const out: AudioTechnicalSpec = spec ? { ...spec } : {};
  const effectiveDuration = durationSec && durationSec > 0 ? durationSec : out.durationSec;

  if ((!out.bitrateKbps || out.bitrateKbps <= 0) && effectiveDuration && effectiveDuration > 0 && totalFileSize && totalFileSize > 0) {
    out.bitrateKbps = Math.round((totalFileSize * 8) / (effectiveDuration * 1000));
  }

  return out;
}
