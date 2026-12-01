export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatGb(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 GB';
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb < 0.01) return `${Number(gb.toFixed(3))} GB`;
  return `${Number(gb.toFixed(2))} GB`;
}

export function formatMbAndGb(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB';
  const mb = bytes / (1024 * 1024);
  const mbStr = mb < 1 ? mb.toFixed(2) : mb.toFixed(1);
  if (bytes < 1024 * 1024 * 1024) {
    return `${mbStr} MB`;
  }
  return `${mbStr} MB, ${formatGb(bytes)}`;
}

export interface LyricLine {
  time: number | null; // seconds if LRC timestamped
  text: string;
}

const LRC_LINE_REGEX = /^\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\](.*)$/;

export function parseLyrics(raw?: string): LyricLine[] {
  if (!raw || !raw.trim()) return [];
  const lines = raw.split(/\r?\n/);
  const parsed: LyricLine[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const match = LRC_LINE_REGEX.exec(trimmed);
    if (match) {
      const mins = Number(match[1]);
      const secs = Number(match[2]);
      const msRaw = match[3] ? match[3].padEnd(3, '0') : '0';
      const ms = Number(msRaw) / 1000;
      const text = match[4].trim();
      if (text) {
        parsed.push({
          time: mins * 60 + secs + ms,
          text,
        });
      }
    } else {
      parsed.push({
        time: null,
        text: trimmed,
      });
    }
  }

  return parsed;
}
