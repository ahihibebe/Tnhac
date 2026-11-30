import type { Track } from '../types/music';

const AUDIO_EXTS = new Set(['mp3', 'flac', 'wav', 'ogg', 'm4a', 'aac', 'webm', 'opus']);

export function isAudioFile(fileName: string): boolean {
  const ext = fileName.split('.').pop()?.toLowerCase() || '';
  return AUDIO_EXTS.has(ext);
}

function parseNameAndArtist(fileName: string): { title: string; artist: string } {
  const base = fileName.replace(/\.[^.]+$/, '');
  const parts = base.split(' - ');
  if (parts.length >= 2) {
    return {
      artist: parts[0].trim() || 'Nhạc trên máy',
      title: parts.slice(1).join(' - ').trim() || base,
    };
  }
  return {
    title: base.trim() || 'Bản nhạc Offline',
    artist: 'Nhạc trên máy',
  };
}

function detectImageBlobFromBytes(bytes: Uint8Array): Blob | null {
  if (bytes.length < 12) return null;
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return new Blob([bytes.slice()], { type: 'image/jpeg' });
  }
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return new Blob([bytes.slice()], { type: 'image/png' });
  }
  return null;
}

async function extractBrowserId3Cover(file: File): Promise<string | undefined> {
  try {
    const sliceSize = Math.min(file.size, 524288);
    const buf = await file.slice(0, sliceSize).arrayBuffer();
    const bytes = new Uint8Array(buf);
    if (bytes.length < 10) return undefined;

    // Check ID3v2 header
    if (bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) {
      const version = bytes[3];
      const tagSize =
        ((bytes[6] & 0x7f) << 21) |
        ((bytes[7] & 0x7f) << 14) |
        ((bytes[8] & 0x7f) << 7) |
        (bytes[9] & 0x7f);
      let offset = 10;
      const end = Math.min(bytes.length, 10 + tagSize);

      while (offset + 10 <= end) {
        const id = String.fromCharCode(
          bytes[offset],
          bytes[offset + 1],
          bytes[offset + 2],
          bytes[offset + 3]
        );
        if (!/^[A-Z0-9]{4}$/.test(id)) break;
        const size =
          version === 4
            ? ((bytes[offset + 4] & 0x7f) << 21) |
              ((bytes[offset + 5] & 0x7f) << 14) |
              ((bytes[offset + 6] & 0x7f) << 7) |
              (bytes[offset + 7] & 0x7f)
            : (bytes[offset + 4] << 24) |
              (bytes[offset + 5] << 16) |
              (bytes[offset + 6] << 8) |
              bytes[offset + 7];
        if (size <= 0) break;
        const payloadStart = offset + 10;
        const payloadEnd = Math.min(end, payloadStart + size);

        if (id === 'APIC' && payloadEnd - payloadStart > 6) {
          const payload = bytes.subarray(payloadStart, payloadEnd);
          const encoding = payload[0];
          const mimeEnd = payload.indexOf(0, 1);
          if (mimeEnd > 0) {
            let p = mimeEnd + 2; // skip null + picType
            if (encoding === 1 || encoding === 2) {
              while (p + 1 < payload.length) {
                if (payload[p] === 0 && payload[p + 1] === 0) {
                  p += 2;
                  break;
                }
                p += 2;
              }
            } else {
              const descEnd = payload.indexOf(0, p);
              p = descEnd >= 0 ? descEnd + 1 : p;
            }
            const imgBlob = detectImageBlobFromBytes(payload.subarray(p));
            if (imgBlob) return URL.createObjectURL(imgBlob);
          }
        }
        offset = payloadStart + size;
      }
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function probeAudioDuration(objectUrl: string): Promise<number> {
  return new Promise((resolve) => {
    const audio = document.createElement('audio');
    let settled = false;
    const finish = (val: number) => {
      if (settled) return;
      settled = true;
      audio.src = '';
      resolve(val);
    };
    const timer = window.setTimeout(() => finish(0), 1500);
    audio.preload = 'metadata';
    audio.onloadedmetadata = () => {
      window.clearTimeout(timer);
      finish(Number.isFinite(audio.duration) ? audio.duration : 0);
    };
    audio.onerror = () => {
      window.clearTimeout(timer);
      finish(0);
    };
    audio.src = objectUrl;
  });
}

export async function filesToOfflineTracks(files: File[], folderLabel = 'Thư mục trên máy'): Promise<Track[]> {
  const audioFiles = files.filter((f) => isAudioFile(f.name));
  const tracks: Track[] = [];

  for (const file of audioFiles) {
    const objectUrl = URL.createObjectURL(file);
    const { title, artist } = parseNameAndArtist(file.name);
    const ext = (file.name.split('.').pop() || 'AUDIO').toUpperCase().slice(0, 6);
    const [coverUrl, duration] = await Promise.all([
      extractBrowserId3Cover(file),
      probeAudioDuration(objectUrl),
    ]);

    let bitrateKbps: number | undefined;
    if (duration > 0 && file.size > 0) {
      bitrateKbps = Math.round((file.size * 8) / (duration * 1000));
    } else if (/320/.test(file.name)) {
      bitrateKbps = 320;
    }

    const now = new Date().toISOString();
    tracks.push({
      id: `offline-${crypto.randomUUID().slice(0, 8)}`,
      title,
      artist,
      album: folderLabel,
      duration,
      format: ext,
      fileName: file.name,
      fileSize: file.size,
      source: 'offline',
      localObjectUrl: objectUrl,
      bitrateKbps,
      coverUrl,
      createdAt: now,
      updatedAt: now,
    });
  }

  return tracks;
}

interface DirectoryHandleLike {
  kind: 'directory' | 'file';
  name: string;
  values?: () => AsyncIterable<DirectoryHandleLike>;
  getFile?: () => Promise<File>;
}

export async function scanDirectoryWithPicker(): Promise<{
  tracks: Track[];
  folderName: string;
}> {
  const pickerFn = (
    window as unknown as {
      showDirectoryPicker?: (opts?: {
        id?: string;
        mode?: 'read';
        startIn?: string;
      }) => Promise<DirectoryHandleLike>;
    }
  ).showDirectoryPicker;

  if (!pickerFn) {
    throw new Error('UNSUPPORTED');
  }

  const rootHandle = await pickerFn({
    id: 'tnhac-downloads',
    mode: 'read',
    startIn: 'downloads',
  });

  const collectedFiles: File[] = [];

  const walk = async (dir: DirectoryHandleLike, depth = 0) => {
    if (depth > 4 || !dir.values) return;
    for await (const entry of dir.values()) {
      if (entry.kind === 'file' && entry.getFile && isAudioFile(entry.name)) {
        const file = await entry.getFile();
        collectedFiles.push(file);
      } else if (entry.kind === 'directory') {
        await walk(entry, depth + 1);
      }
    }
  };

  await walk(rootHandle);
  const tracks = await filesToOfflineTracks(collectedFiles, rootHandle.name || 'Download');
  return { tracks, folderName: rootHandle.name || 'Download' };
}
