export type TrackSource = 'b2' | 'local' | 'offline';

export interface Track {
  id: string;
  title: string;
  artist: string;
  album: string;
  duration: number; // seconds, 0 if unknown until loaded
  format: string; // e.g., MP3, FLAC, WAV
  fileName: string; // original or B2 object key
  fileSize: number; // bytes
  source: TrackSource;
  localObjectUrl?: string; // blob: or capacitor local file URL for offline scanned files
  fallbackObjectUrl?: string; // content:// proxy fallback on Android Scoped Storage
  remoteStreamUrl?: string; // temporary server relay stream URL for multi-device offline sync
  bitrateKbps?: number;
  b2FileId?: string;
  b2BucketId?: string;
  b2BucketName?: string;
  coverUrl?: string;
  lyrics?: string;
  createdAt: string;
  updatedAt: string;
}

export interface OnlineStorageStats {
  totalBytes: number;
  usedBytes: number;
  remainingBytes: number;
  quotaGb: number;
  source: 'b2' | 'local';
}

export interface B2ConfigStatus {
  configured: boolean;
  hasApplicationKey?: boolean;
  appKeyMasked?: string;
  keyIdMasked: string;
  bucketName: string;
  bucketId: string;
  source: 'env' | 'saved' | 'none';
  lastSyncedAt?: string;
  storage?: OnlineStorageStats;
}

export type VisualizerMode = 'bars' | 'wave' | 'disc' | 'cover';

export type RepeatMode = 'off' | 'all' | 'one';

export type EqPresetId = 'flat' | 'bass' | 'crystal' | 'acoustic' | 'vocal';

export type FormatFilter = 'all' | 'mp3' | 'wav' | 'flac' | 'm4a' | 'ogg' | '320' | '128';

export interface AppearanceSettings {
  wallpaperUrl: string; // empty string = pure crisp white
  whiteVeilOpacity: number; // 0 to 100 (% white overlay over wallpaper)
  surfaceOpacity: number; // 45 to 100 (% opacity of cards/panels)
  blurAmount: number; // 0 to 24 (px backdrop blur)
}
