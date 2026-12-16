export type TrackSource = 'b2' | 'local' | 'offline';

export interface Track {
  id: string;
  title: string;
  artist: string;
  album: string;
  folderName?: string;
  duration: number; // seconds, 0 if unknown until loaded
  format: string; // e.g., MP3, FLAC, WAV
  fileName: string; // original or B2 object key
  fileSize: number; // bytes
  source: TrackSource;
  localObjectUrl?: string; // blob: or native proxy URL for offline scanned files
  fallbackObjectUrl?: string; // fallback blob: URL when LAN proxy fails
  remoteStreamUrl?: string; // stream URL received from host in multi-device sync
  lanStreamUrl?: string; // host LAN HTTP URL on same Wi-Fi
  lanCoverUrl?: string; // host LAN cover URL on same Wi-Fi
  hostClientId?: string; // host peer clientId for offline P2P streaming
  bitrateKbps?: number;
  sampleRate?: number; // Hz, e.g. 44100, 96000, 192000
  bitDepth?: number; // bits per sample, e.g. 16, 24, 32
  isLossless?: boolean;
  b2FileId?: string;
  b2BucketId?: string;
  b2BucketName?: string;
  coverUrl?: string;
  lyrics?: string;
  createdAt: string;
  updatedAt: string;
}

export interface OnlineStorageStats {
  usedBytes: number;
  quotaBytes: number;
  remainingBytes: number;
  trackCount: number;
  bucketName?: string;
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

export type VisualizerMode = 'bars' | 'wave' | 'disc' | 'cover' | 'lyrics';

export type RepeatMode = 'off' | 'all' | 'one';

export type EqPresetId = 'flat' | 'bass' | 'crystal' | 'acoustic' | 'vocal';

export type FormatFilter =
  | 'all'
  | 'hires'
  | 'lossless'
  | 'wav'
  | 'flac'
  | 'mp3'
  | 'm4a'
  | 'ogg'
  | '320'
  | '128';

export type OfflineSortBy = 'mostPlayed' | 'name';

export type SeekbarMarioStyle =
  | 'cat-yarn'
  | 'pixel-mario'
  | 'fire-mario'
  | 'ice-mario'
  | 'luigi'
  | 'star-mario';

export type PlaylistScrollbarStyle =
  | 'cute-cat'
  | 'yarn-roll'
  | 'cat-paw'
  | 'music-cloud'
  | 'mario';

export type PlayButtonStyle = 'cat-paw' | 'classic';

export type UiThemeColor = 'auto' | 'pink' | 'sky' | 'violet' | 'emerald' | 'amber';

export type HapticVibrateStyle = 'gentle' | 'standard' | 'crisp' | 'strong' | 'heartbeat';

export interface AppearanceSettings {
  wallpaperUrl: string; // empty string = pure crisp white
  whiteVeilOpacity: number; // 0 to 100 (% white overlay over wallpaper)
  surfaceOpacity: number; // 35 to 100 (% opacity of cards/panels)
  barOpacity: number; // 0 to 100 (% opacity of bottom tab bar & mini player)
  blurAmount: number; // 0 to 24 (px backdrop blur)
  defaultCoverUrl: string; // empty string = built-in vinyl cover
  defaultCoverOpacity: number; // 0 to 100 (% opacity of cover on visualizer/preview)
  defaultCoverScale: number; // 50 to 400 (% pinch-zoom scale)
  defaultCoverOffsetX: number; // -60 to 60 (% horizontal pan offset)
  defaultCoverOffsetY: number; // -60 to 60 (% vertical pan offset)
  marqueeTxtFileName?: string;
  marqueeTxtLines?: string[];
  knittedWidgetEnabled?: boolean;
  widgetSize?: 'compact' | 'medium' | 'large';
  widgetWidth?: number;
  widgetGlassOpacity?: number;
  miniBarGlassOpacity?: number;
  visualizerBarColor?: string;
  visualizerBarOpacity?: number;
  seekbarMarioStyle?: SeekbarMarioStyle;
  playlistScrollbarStyle?: PlaylistScrollbarStyle;
  playButtonStyle?: PlayButtonStyle;
  uiThemeColor?: UiThemeColor;
  glass3dEnabled?: boolean;
  buttonSoundsEnabled?: boolean;
  shakeToNextEnabled?: boolean;
  hapticVibrateEnabled?: boolean;
  menuHapticEnabled?: boolean;
  hapticVibrateStyle?: HapticVibrateStyle;
}
