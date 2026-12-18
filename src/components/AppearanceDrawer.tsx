import {
  Check,
  CheckCircle2,
  Cloud,
  Copy,
  Dices,
  ExternalLink,
  FileText,
  HeartHandshake,
  ImagePlus,
  Info,
  MessageCircle,
  Move,
  Palette,
  RotateCcw,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  UserRound,
  Vibrate,
  Volume2,
  X,
} from 'lucide-react';
import {
  memo,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type MouseEvent as ReactMouseEvent,
  type TouchEvent as ReactTouchEvent,
} from 'react';
import type {
  AppearanceSettings,
  B2ConfigStatus,
  HapticVibrateStyle,
  Track,
} from '../types/music';
import {
  KnittedPlayerWidget,
  KnittedYarnBallIcon,
} from './KnittedPlayerWidget';
import { SeekbarRunnerIcon, SEEKBAR_MARIO_OPTIONS } from './MarioSeekbar';
import {
  PLAY_BUTTON_OPTIONS,
  PlayButtonStylePreviewIcon,
} from './CatPawPlayButton';
import {
  PLAYLIST_SCROLLBAR_OPTIONS,
  PlaylistScrollbarIcon,
} from './PlaylistCuteScrollbar';
import { BUILTIN_DEFAULT_COVER, getDefaultCoverStyle } from './TrackCoverImage';
import {
  getUiThemePalette,
  resolveUiColor,
  UI_THEME_COLOR_OPTIONS,
  type UiThemeColor,
} from '../utils/themeColors';
import {
  HAPTIC_STYLE_OPTIONS,
  playUiSound,
  previewUiHapticStyle,
  setUiHapticStyle,
  setUiHapticsEnabled,
  setUiMenuHapticsEnabled,
  setUiSoundsEnabled,
  triggerUiHaptic,
} from '../utils/uiSounds';
import { isCapacitorNative } from '../utils/api';
import { openNativeExternalUrl } from '../utils/offlineScanner';

interface AppearanceDrawerProps {
  open: boolean;
  onClose: () => void;
  settings: AppearanceSettings;
  onChange: (next: AppearanceSettings) => void;
  adminAuthenticated: boolean;
  adminUsername: string | null;
  b2Status: B2ConfigStatus;
  onOpenAdmin: () => void;
  currentTrack?: Track | null;
  isPlaying?: boolean;
  getLiveCurrentTime?: () => number;
  duration?: number;
  onTogglePlay?: () => void;
  onPrev?: () => void;
  onNext?: () => void;
}

const WALLPAPER_PRESETS = [
  {
    id: 'pure-white',
    label: 'Trắng tinh khiết',
    url: '',
  },
  {
    id: 'clouds',
    label: 'Mây trắng kiến trúc',
    url: '/src/assets/images/wallpaper_minimal_clouds_1796010502154.jpg',
  },
  {
    id: 'botanical',
    label: 'Hoa trà kính mờ',
    url: '/src/assets/images/wallpaper_botanical_glass_1796010501962.jpg',
  },
  {
    id: 'studio',
    label: 'Phòng nghe Bắc Âu',
    url: '/src/assets/images/wallpaper_acoustic_studio_1796010502263.jpg',
  },
];

const VISUALIZER_BAR_COLOR_PRESETS = [
  { id: '#0ea5e9', label: 'Xanh trời' },
  { id: '#6366f1', label: 'Xanh chàm' },
  { id: '#10b981', label: 'Ngọc lục' },
  { id: '#f43f5e', label: 'Hồng đỏ' },
  { id: '#f59e0b', label: 'Vàng hổ phách' },
  { id: '#a855f7', label: 'Tím neon' },
  { id: '#ffffff', label: 'Trắng sáng' },
];

const INFO_FACEBOOK_URL = 'https://www.facebook.com/truongalone';
const INFO_MESSENGER_URL = 'https://m.me/truongalone';
const INFO_BANK_NAME = 'MB Bank';
const INFO_BANK_ACCOUNT = '220011026789';

function handleOpenExternalInfoLink(
  e: ReactMouseEvent<HTMLAnchorElement>,
  url: string
) {
  if (!isCapacitorNative()) return;
  e.preventDefault();
  void openNativeExternalUrl(url);
}

async function copyInfoText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function parseTickerLinesFromTxt(raw: string): string[] {
  const results: string[] = [];
  const rawLines = raw.replace(/^\uFEFF/, '').split(/\r?\n/);
  for (const line of rawLines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const quotedMatches = Array.from(trimmed.matchAll(/["“]([^"”]+)["”]/g))
      .map((m) => m[1].trim())
      .filter(Boolean);
    if (quotedMatches.length > 0) {
      results.push(...quotedMatches);
    } else {
      results.push(trimmed);
    }
  }
  return results;
}

async function compressImageDataUrlIfNeeded(file: File): Promise<string> {
  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Không thể đọc tệp hình ảnh.'));
      }
    };
    reader.onerror = () => reject(new Error('Không thể đọc tệp hình ảnh.'));
    reader.readAsDataURL(file);
  });

  if (file.size <= 350 * 1024) {
    return rawDataUrl;
  }

  return new Promise<string>((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const maxDim = 1080;
        let width = img.naturalWidth || img.width;
        let height = img.naturalHeight || img.height;
        if (!width || !height) {
          resolve(rawDataUrl);
          return;
        }
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.max(1, Math.round(width * ratio));
          height = Math.max(1, Math.round(height * ratio));
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(rawDataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const targetMime = file.type === 'image/png' ? 'image/webp' : 'image/jpeg';
        const compressed = canvas.toDataURL(targetMime, 0.86);
        resolve(compressed.length < rawDataUrl.length ? compressed : rawDataUrl);
      } catch {
        resolve(rawDataUrl);
      }
    };
    img.onerror = () => resolve(rawDataUrl);
    img.src = rawDataUrl;
  });
}

export const AppearanceDrawer = memo(function AppearanceDrawer({
  open,
  onClose,
  settings,
  onChange,
  adminAuthenticated,
  adminUsername,
  b2Status,
  onOpenAdmin,
  currentTrack = null,
  isPlaying = false,
  getLiveCurrentTime,
  duration = 0,
  onTogglePlay,
  onPrev,
  onNext,
}: AppearanceDrawerProps) {
  const [drawerTab, setDrawerTab] = useState<'wallpaper' | 'effects' | 'utilities' | 'admin' | 'info'>('wallpaper');
  const [presetsReady, setPresetsReady] = useState(false);
  const [previewCurrentTime, setPreviewCurrentTime] = useState(() =>
    getLiveCurrentTime ? getLiveCurrentTime() : 0
  );
  const [copiedInfoKey, setCopiedInfoKey] = useState<'fb' | 'messenger' | 'bank' | null>(null);
  const [urlInput, setUrlInput] = useState(
    settings.wallpaperUrl.startsWith('http') ? settings.wallpaperUrl : ''
  );
  const [uploadError, setUploadError] = useState('');
  const [wallpaperNotice, setWallpaperNotice] = useState('');
  const [selectedFileName, setSelectedFileName] = useState('');

  const [coverError, setCoverError] = useState('');
  const [coverNotice, setCoverNotice] = useState('');
  const [coverFileName, setCoverFileName] = useState('');
  const [txtError, setTxtError] = useState('');
  const [txtNotice, setTxtNotice] = useState('');
  const [manualTickerInput, setManualTickerInput] = useState(() =>
    (settings.marqueeTxtLines || []).join('\n')
  );

  const coverFrameRef = useRef<HTMLDivElement | null>(null);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const gestureRef = useRef<{
    mode: 'none' | 'drag' | 'pinch';
    startX: number;
    startY: number;
    startDist: number;
    startScale: number;
    startOffsetX: number;
    startOffsetY: number;
  }>({
    mode: 'none',
    startX: 0,
    startY: 0,
    startDist: 1,
    startScale: 100,
    startOffsetX: 0,
    startOffsetY: 0,
  });

  useEffect(() => {
    setUrlInput(settings.wallpaperUrl.startsWith('http') ? settings.wallpaperUrl : '');
  }, [settings.wallpaperUrl]);

  useEffect(() => {
    if (!open) {
      setPresetsReady(false);
      return;
    }
    let innerId = 0;
    const outerId = window.requestAnimationFrame(() => {
      innerId = window.requestAnimationFrame(() => setPresetsReady(true));
    });
    return () => {
      window.cancelAnimationFrame(outerId);
      if (innerId) window.cancelAnimationFrame(innerId);
    };
  }, [open]);

  useEffect(() => {
    if (!open || drawerTab !== 'utilities' || !getLiveCurrentTime) return;
    setPreviewCurrentTime(getLiveCurrentTime());
    if (!isPlaying) return;
    const timer = window.setInterval(() => {
      setPreviewCurrentTime(getLiveCurrentTime());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [open, drawerTab, isPlaying, getLiveCurrentTime]);

  useEffect(() => {
    if (!open || drawerTab !== 'wallpaper') return;
    const handleWindowMouseMove = (e: MouseEvent) => {
      if (gestureRef.current.mode !== 'drag') return;
      const frame = coverFrameRef.current;
      if (!frame) return;
      const rect = frame.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const dxPct = ((e.clientX - gestureRef.current.startX) / rect.width) * 100;
      const dyPct = ((e.clientY - gestureRef.current.startY) / rect.height) * 100;
      const cur = settingsRef.current;
      onChange({
        ...cur,
        defaultCoverOffsetX: clamp(Math.round((gestureRef.current.startOffsetX + dxPct) * 10) / 10, -60, 60),
        defaultCoverOffsetY: clamp(Math.round((gestureRef.current.startOffsetY + dyPct) * 10) / 10, -60, 60),
      });
    };

    const handleWindowMouseUp = () => {
      if (gestureRef.current.mode === 'drag') {
        gestureRef.current.mode = 'none';
      }
    };

    window.addEventListener('mousemove', handleWindowMouseMove);
    window.addEventListener('mouseup', handleWindowMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleWindowMouseMove);
      window.removeEventListener('mouseup', handleWindowMouseUp);
    };
  }, [open, drawerTab, onChange]);

  useEffect(() => {
    if (!open || drawerTab !== 'wallpaper') return;
    const frame = coverFrameRef.current;
    if (!frame) return;

    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      const delta = e.deltaY < 0 ? 10 : -10;
      const cur = settingsRef.current;
      onChange({
        ...cur,
        defaultCoverScale: clamp(cur.defaultCoverScale + delta, 50, 400),
      });
    };

    frame.addEventListener('wheel', handleWheel, { passive: false });
    return () => {
      frame.removeEventListener('wheel', handleWheel);
    };
  }, [open, drawerTab, onChange]);

  if (!open) return null;

  const handleFileUpload = (e: ChangeEvent<HTMLInputElement>) => {
    setUploadError('');
    setWallpaperNotice('');
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setUploadError('Vui lòng chọn tệp hình ảnh (JPG, PNG, WEBP).');
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      setUploadError('Ảnh nền tối đa 4 MB để đảm bảo lưu mượt trên trình duyệt.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setSelectedFileName(file.name);
        setWallpaperNotice(`Đã chọn ảnh nền từ máy: ${file.name}`);
        onChange({
          ...settings,
          wallpaperUrl: reader.result,
          whiteVeilOpacity: settings.wallpaperUrl ? settings.whiteVeilOpacity : 78,
        });
      }
    };
    reader.readAsDataURL(file);
  };

  const applyCustomUrl = () => {
    setUploadError('');
    setWallpaperNotice('');
    const trimmed = urlInput.trim();
    if (!trimmed) {
      setSelectedFileName('');
      onChange({ ...settings, wallpaperUrl: '' });
      return;
    }
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        setUploadError('Liên kết ảnh phải bắt đầu bằng http:// hoặc https://');
        return;
      }
      setSelectedFileName('');
      setWallpaperNotice('Đã chọn ảnh từ liên kết');
      onChange({
        ...settings,
        wallpaperUrl: parsed.toString(),
        whiteVeilOpacity: settings.wallpaperUrl ? settings.whiteVeilOpacity : 78,
      });
    } catch {
      setUploadError('Địa chỉ URL hình ảnh không hợp lệ.');
    }
  };

  const handleTickerTxtUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    setTxtError('');
    setTxtNotice('');
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.txt') && file.type !== 'text/plain') {
      setTxtError('Vui lòng chọn tệp văn bản (.txt).');
      return;
    }
    if (file.size > 512 * 1024) {
      setTxtError('Tệp .txt tối đa 512 KB.');
      return;
    }
    try {
      const text = await file.text();
      const lines = parseTickerLinesFromTxt(text);
      if (lines.length === 0) {
        setTxtError('Không tìm thấy nội dung chữ chạy trong tệp .txt này.');
        return;
      }
      setManualTickerInput(lines.join('\n'));
      setTxtNotice(`Đã nạp ${lines.length} dòng từ ${file.name}`);
      onChange({
        ...settings,
        marqueeTxtFileName: file.name,
        marqueeTxtLines: lines,
      });
    } catch {
      setTxtError('Không thể đọc nội dung tệp .txt này.');
    }
  };

  const applyManualTicker = () => {
    setTxtError('');
    setTxtNotice('');
    const lines = parseTickerLinesFromTxt(manualTickerInput);
    if (lines.length === 0) {
      setTxtError('Vui lòng nhập ít nhất 1 dòng nội dung chữ chạy.');
      return;
    }
    setTxtNotice(`Đã áp dụng ${lines.length} dòng chữ chạy tự nhập.`);
    onChange({
      ...settings,
      marqueeTxtFileName: 'Tự nhập',
      marqueeTxtLines: lines,
    });
  };

  const clearTickerTxt = () => {
    setTxtError('');
    setManualTickerInput('');
    setTxtNotice('Đã xóa chữ chạy tùy chỉnh, dùng câu mặc định.');
    onChange({
      ...settings,
      marqueeTxtFileName: '',
      marqueeTxtLines: [],
    });
  };

  const handleDefaultCoverUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    setCoverError('');
    setCoverNotice('');
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setCoverError('Vui lòng chọn tệp hình ảnh (JPG, PNG, WEBP).');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setCoverError('Ảnh cover tối đa 10 MB.');
      return;
    }
    try {
      const dataUrl = await compressImageDataUrlIfNeeded(file);
      setCoverFileName(file.name);
      setCoverNotice(`Đã tải ảnh cover từ máy: ${file.name}`);
      onChange({
        ...settings,
        defaultCoverUrl: dataUrl,
        defaultCoverScale: 100,
        defaultCoverOffsetX: 0,
        defaultCoverOffsetY: 0,
      });
    } catch {
      setCoverError('Không thể xử lý tệp hình ảnh này.');
    }
  };

  const resetCoverPositionOnly = () => {
    onChange({
      ...settings,
      defaultCoverScale: 100,
      defaultCoverOffsetX: 0,
      defaultCoverOffsetY: 0,
    });
  };

  const resetDefaultCover = () => {
    setCoverError('');
    setCoverNotice('Đã khôi phục ảnh cover mặc định ban đầu.');
    setCoverFileName('');
    onChange({
      ...settings,
      defaultCoverUrl: '',
      defaultCoverOpacity: 100,
      defaultCoverScale: 100,
      defaultCoverOffsetX: 0,
      defaultCoverOffsetY: 0,
    });
  };

  const handleCoverTouchStart = (e: ReactTouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2) {
      const t1 = e.touches[0];
      const t2 = e.touches[1];
      const dist = Math.max(1, Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY));
      const midX = (t1.clientX + t2.clientX) / 2;
      const midY = (t1.clientY + t2.clientY) / 2;
      gestureRef.current = {
        mode: 'pinch',
        startX: midX,
        startY: midY,
        startDist: dist,
        startScale: settings.defaultCoverScale,
        startOffsetX: settings.defaultCoverOffsetX,
        startOffsetY: settings.defaultCoverOffsetY,
      };
    } else if (e.touches.length === 1) {
      const t = e.touches[0];
      gestureRef.current = {
        mode: 'drag',
        startX: t.clientX,
        startY: t.clientY,
        startDist: 1,
        startScale: settings.defaultCoverScale,
        startOffsetX: settings.defaultCoverOffsetX,
        startOffsetY: settings.defaultCoverOffsetY,
      };
    }
  };

  const handleCoverTouchMove = (e: ReactTouchEvent<HTMLDivElement>) => {
    const frame = coverFrameRef.current;
    if (!frame) return;
    const rect = frame.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    if (e.touches.length === 2) {
      const t1 = e.touches[0];
      const t2 = e.touches[1];
      const dist = Math.max(1, Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY));
      const midX = (t1.clientX + t2.clientX) / 2;
      const midY = (t1.clientY + t2.clientY) / 2;
      if (gestureRef.current.mode !== 'pinch') {
        gestureRef.current = {
          mode: 'pinch',
          startX: midX,
          startY: midY,
          startDist: dist,
          startScale: settingsRef.current.defaultCoverScale,
          startOffsetX: settingsRef.current.defaultCoverOffsetX,
          startOffsetY: settingsRef.current.defaultCoverOffsetY,
        };
        return;
      }
      const nextScale = clamp(
        Math.round(gestureRef.current.startScale * (dist / gestureRef.current.startDist)),
        50,
        400
      );
      const dxPct = ((midX - gestureRef.current.startX) / rect.width) * 100;
      const dyPct = ((midY - gestureRef.current.startY) / rect.height) * 100;
      onChange({
        ...settingsRef.current,
        defaultCoverScale: nextScale,
        defaultCoverOffsetX: clamp(Math.round((gestureRef.current.startOffsetX + dxPct) * 10) / 10, -60, 60),
        defaultCoverOffsetY: clamp(Math.round((gestureRef.current.startOffsetY + dyPct) * 10) / 10, -60, 60),
      });
    } else if (e.touches.length === 1 && gestureRef.current.mode === 'drag') {
      const t = e.touches[0];
      const dxPct = ((t.clientX - gestureRef.current.startX) / rect.width) * 100;
      const dyPct = ((t.clientY - gestureRef.current.startY) / rect.height) * 100;
      onChange({
        ...settingsRef.current,
        defaultCoverOffsetX: clamp(Math.round((gestureRef.current.startOffsetX + dxPct) * 10) / 10, -60, 60),
        defaultCoverOffsetY: clamp(Math.round((gestureRef.current.startOffsetY + dyPct) * 10) / 10, -60, 60),
      });
    }
  };

  const handleCoverTouchEnd = (e: ReactTouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 1) {
      const t = e.touches[0];
      gestureRef.current = {
        mode: 'drag',
        startX: t.clientX,
        startY: t.clientY,
        startDist: 1,
        startScale: settingsRef.current.defaultCoverScale,
        startOffsetX: settingsRef.current.defaultCoverOffsetX,
        startOffsetY: settingsRef.current.defaultCoverOffsetY,
      };
    } else if (e.touches.length === 0) {
      gestureRef.current.mode = 'none';
    }
  };

  const handleCoverMouseDown = (e: ReactMouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    gestureRef.current = {
      mode: 'drag',
      startX: e.clientX,
      startY: e.clientY,
      startDist: 1,
      startScale: settings.defaultCoverScale,
      startOffsetX: settings.defaultCoverOffsetX,
      startOffsetY: settings.defaultCoverOffsetY,
    };
  };

  const isCustomPersonalImage =
    Boolean(settings.wallpaperUrl) &&
    !WALLPAPER_PRESETS.some((preset) => preset.url === settings.wallpaperUrl);

  const previewCoverSrc = settings.defaultCoverUrl.trim() || BUILTIN_DEFAULT_COVER;
  const previewCoverStyle = {
    ...getDefaultCoverStyle(settings),
    opacity: Math.max(0, Math.min(100, settings.defaultCoverOpacity)) / 100,
  };

  return (
    <div
      className="fixed inset-x-0 top-0 bottom-14 sm:inset-0 z-30 sm:z-50 flex justify-end bg-slate-900/35 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <aside
        className="w-full max-w-md tnhac-glass-3d-modal h-full flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        aria-label="Cài đặt TNhac"
      >
        <div className="shrink-0 flex items-center justify-between px-4 sm:px-5 py-2.5 border-b-2 border-slate-300/80">
          <h2 className="text-sm sm:text-base font-semibold text-slate-900 truncate">
            Cài đặt TNhac
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 hover:bg-white/50 transition-colors shrink-0"
            aria-label="Đóng bảng cài đặt"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Sub-tabs inside Cài đặt */}
        <div className="px-4 sm:px-5 pt-2.5 shrink-0">
          <div className="grid grid-cols-5 gap-1 p-1 rounded-xl tnhac-glass-3d-sub">
            <button
              type="button"
              onClick={() => setDrawerTab('wallpaper')}
              className={`min-w-0 overflow-hidden flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1 py-1.5 px-1 text-[10px] sm:text-[11px] leading-tight font-semibold rounded-lg transition-colors ${
                drawerTab === 'wallpaper'
                  ? 'bg-white text-sky-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Palette className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate max-w-full">Ảnh nền</span>
            </button>
            <button
              type="button"
              onClick={() => setDrawerTab('effects')}
              className={`min-w-0 overflow-hidden flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1 py-1.5 px-1 text-[10px] sm:text-[11px] leading-tight font-semibold rounded-lg transition-colors ${
                drawerTab === 'effects'
                  ? 'bg-white text-sky-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate max-w-full">Hiệu ứng</span>
            </button>
            <button
              type="button"
              onClick={() => setDrawerTab('utilities')}
              className={`min-w-0 overflow-hidden flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1 py-1.5 px-1 text-[10px] sm:text-[11px] leading-tight font-semibold rounded-lg transition-colors ${
                drawerTab === 'utilities'
                  ? 'bg-white text-sky-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate max-w-full">Hiển thị</span>
            </button>
            <button
              type="button"
              onClick={() => setDrawerTab('admin')}
              className={`min-w-0 overflow-hidden flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1 py-1.5 px-1 text-[10px] sm:text-[11px] leading-tight font-semibold rounded-lg transition-colors ${
                drawerTab === 'admin'
                  ? 'bg-white text-sky-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Shield className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate max-w-full">Quản trị</span>
            </button>
            <button
              type="button"
              onClick={() => setDrawerTab('info')}
              className={`min-w-0 overflow-hidden flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1 py-1.5 px-1 text-[10px] sm:text-[11px] leading-tight font-semibold rounded-lg transition-colors ${
                drawerTab === 'info'
                  ? 'bg-white text-sky-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Info className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate max-w-full">Info</span>
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain px-4 sm:px-5 py-3.5 space-y-4">
          {drawerTab === 'wallpaper' ? (
            <>
              {/* Wallpaper presets */}
              <section className="space-y-2">
                <h3 className="text-xs font-semibold text-slate-900">Mẫu nền có sẵn</h3>
                <div className="grid grid-cols-2 gap-2">
                  {WALLPAPER_PRESETS.map((preset) => {
                    const isActive = settings.wallpaperUrl === preset.url;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          setWallpaperNotice('');
                          setSelectedFileName('');
                          onChange({
                            ...settings,
                            wallpaperUrl: preset.url,
                            whiteVeilOpacity:
                              preset.url === ''
                                ? 100
                                : settings.whiteVeilOpacity === 100
                                  ? 78
                                  : settings.whiteVeilOpacity,
                          });
                        }}
                        className={`min-w-0 flex items-center gap-2 text-left rounded-xl border p-1.5 transition-colors ${
                          isActive
                            ? 'border-sky-600 ring-1 ring-sky-600 bg-sky-50/50'
                            : 'border-slate-200 hover:border-slate-300 bg-white'
                        }`}
                      >
                        <div className="w-11 h-8 rounded-md overflow-hidden border border-slate-200/80 bg-slate-100 shrink-0">
                          {preset.url ? (
                            presetsReady ? (
                              <img
                                src={preset.url}
                                alt={preset.label}
                                loading="lazy"
                                decoding="async"
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <div className="w-full h-full bg-slate-100" />
                            )
                          ) : (
                            <div className="w-full h-full bg-white flex items-center justify-center text-[9px] font-mono text-slate-400">
                              #FFF
                            </div>
                          )}
                        </div>
                        <span className="min-w-0 flex-1 text-[11px] font-medium text-slate-800 leading-tight line-clamp-2">
                          {preset.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Upload custom image */}
              <section className="space-y-2 pt-4 border-t-2 border-slate-300/85">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-slate-900">Ảnh cá nhân</h3>
                  <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-dashed border-sky-400/80 bg-sky-50/40 hover:bg-sky-50 cursor-pointer transition-colors text-[11px] font-semibold text-sky-700 shrink-0">
                    <ImagePlus className="w-3.5 h-3.5 shrink-0" />
                    <span>Chọn từ máy</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleFileUpload}
                      className="sr-only"
                    />
                  </label>
                </div>

                <div className="flex items-stretch gap-1.5 min-w-0">
                  <input
                    type="url"
                    value={urlInput}
                    onChange={(e) => setUrlInput(e.target.value)}
                    placeholder="Hoặc dán liên kết https://..."
                    className="min-w-0 flex-1 px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 focus:outline-none focus:border-sky-600 bg-white text-slate-900"
                  />
                  <button
                    type="button"
                    onClick={applyCustomUrl}
                    className="px-3 py-1.5 text-[11px] font-semibold rounded-lg bg-slate-900 text-white hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                  >
                    Áp dụng
                  </button>
                </div>

                {wallpaperNotice && (
                  <p className="flex items-center gap-1.5 text-[11px] font-medium text-emerald-700">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span className="min-w-0 truncate">{wallpaperNotice}</span>
                  </p>
                )}

                {isCustomPersonalImage && (
                  <div className="rounded-lg border border-slate-200 bg-slate-50/80 p-1.5 flex items-center gap-2.5">
                    <img
                      src={settings.wallpaperUrl}
                      alt="Ảnh nền đã chọn"
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      className="w-12 h-8 rounded-md object-cover border border-slate-200 shrink-0 bg-white"
                    />
                    <p className="min-w-0 flex-1 text-[11px] font-medium text-slate-700 truncate">
                      {settings.wallpaperUrl.startsWith('data:')
                        ? selectedFileName || 'Ảnh cá nhân từ máy'
                        : 'Ảnh từ liên kết đang bật'}
                    </p>
                  </div>
                )}

                {uploadError && <p className="text-[11px] text-red-600">{uploadError}</p>}
              </section>

              {/* Transparency & Glass Sliders (single-line rows) */}
              <section className="space-y-2.5 pt-4 border-t-2 border-slate-300/85">
                <h3 className="text-xs font-semibold text-slate-900">Độ trong suốt &amp; Kính mờ</h3>

                <div className="space-y-2.5">
                  <div className="flex items-center gap-2.5 text-[11px]">
                    <span className="font-medium text-slate-700 w-[108px] shrink-0 whitespace-nowrap">
                      Phủ trắng nền
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={settings.whiteVeilOpacity}
                      onChange={(e) =>
                        onChange({ ...settings, whiteVeilOpacity: Number(e.target.value) })
                      }
                      className="flex-1 min-w-0 ttpod-range"
                    />
                    <span className="font-mono text-slate-600 w-9 text-right shrink-0 tabular-nums">
                      {settings.whiteVeilOpacity}%
                    </span>
                  </div>

                  <div className="flex items-center gap-2.5 text-[11px]">
                    <span className="font-medium text-slate-700 w-[108px] shrink-0 whitespace-nowrap">
                      Khung trình phát
                    </span>
                    <input
                      type="range"
                      min={35}
                      max={100}
                      value={settings.surfaceOpacity}
                      onChange={(e) =>
                        onChange({ ...settings, surfaceOpacity: Number(e.target.value) })
                      }
                      className="flex-1 min-w-0 ttpod-range"
                    />
                    <span className="font-mono text-slate-600 w-9 text-right shrink-0 tabular-nums">
                      {settings.surfaceOpacity}%
                    </span>
                  </div>

                  <div className="flex items-center gap-2.5 text-[11px]">
                    <span className="font-medium text-slate-700 w-[108px] shrink-0 whitespace-nowrap">
                      Tab &amp; Mini bar
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={settings.barOpacity}
                      onChange={(e) =>
                        onChange({ ...settings, barOpacity: Number(e.target.value) })
                      }
                      className="flex-1 min-w-0 ttpod-range"
                    />
                    <span className="font-mono text-slate-600 w-9 text-right shrink-0 tabular-nums">
                      {settings.barOpacity}%
                    </span>
                  </div>

                  <div className="flex items-center gap-2.5 text-[11px]">
                    <span className="font-medium text-slate-700 w-[108px] shrink-0 whitespace-nowrap">
                      Độ mờ kính
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={24}
                      value={settings.blurAmount}
                      onChange={(e) =>
                        onChange({ ...settings, blurAmount: Number(e.target.value) })
                      }
                      className="flex-1 min-w-0 ttpod-range"
                    />
                    <span className="font-mono text-slate-600 w-9 text-right shrink-0 tabular-nums">
                      {settings.blurAmount}px
                    </span>
                  </div>
                </div>
              </section>

              {/* Default Cover moved to bottom of Ảnh nền tab */}
              <section className="space-y-2.5 pt-4 border-t-2 border-slate-300/85">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="text-xs font-semibold text-slate-900">Ảnh cover mặc định</h3>
                    <p className="text-[11px] text-slate-500 truncate">
                      Dùng khi bài hát chưa có ảnh cover nhúng
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={resetDefaultCover}
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md border border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-50 transition-colors shrink-0"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Mặc định</span>
                  </button>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-2.5 space-y-2">
                  <div className="flex items-center justify-between text-[11px] text-slate-500">
                    <span className="inline-flex items-center gap-1 font-medium text-slate-700">
                      <Move className="w-3 h-3 text-sky-600" />
                      <span>Kéo / chụm 2 ngón để căn</span>
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-slate-600 tabular-nums">
                        {settings.defaultCoverScale}%
                      </span>
                      {(settings.defaultCoverScale !== 100 ||
                        settings.defaultCoverOffsetX !== 0 ||
                        settings.defaultCoverOffsetY !== 0) && (
                        <button
                          type="button"
                          onClick={resetCoverPositionOnly}
                          className="text-[11px] font-medium text-sky-700 hover:underline"
                        >
                          Căn giữa
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Fixed interactive frame */}
                  <div
                    ref={coverFrameRef}
                    onTouchStart={handleCoverTouchStart}
                    onTouchMove={handleCoverTouchMove}
                    onTouchEnd={handleCoverTouchEnd}
                    onTouchCancel={handleCoverTouchEnd}
                    onMouseDown={handleCoverMouseDown}
                    className="relative w-full h-40 sm:h-44 rounded-xl overflow-hidden border border-white/80 bg-[linear-gradient(45deg,#e2e8f0_25%,transparent_25%),linear-gradient(-45deg,#e2e8f0_25%,transparent_25%),linear-gradient(45deg,transparent_75%,#e2e8f0_75%),linear-gradient(-45deg,transparent_75%,#e2e8f0_75%)] bg-[length:16px_16px] bg-[position:0_0,0_8px,8px_-8px,-8px_0] bg-white shadow-[0_12px_24px_-8px_rgba(15,23,42,0.28)] touch-none select-none cursor-grab active:cursor-grabbing"
                  >
                    <img
                      src={previewCoverSrc}
                      alt="Xem trước ảnh cover mặc định"
                      loading="lazy"
                      decoding="async"
                      draggable={false}
                      referrerPolicy="no-referrer"
                      style={previewCoverStyle}
                      className="w-full h-full pointer-events-none select-none"
                    />
                    <div className="pointer-events-none absolute inset-0 rounded-xl ring-1 ring-inset ring-slate-900/10" />
                  </div>

                  {coverFileName && (
                    <p className="text-[11px] text-slate-600 truncate">
                      Tệp: <span className="font-medium">{coverFileName}</span>
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2.5 text-[11px]">
                  <span className="font-medium text-slate-700 w-[114px] shrink-0 whitespace-nowrap">
                    Độ hiển thị cover
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={settings.defaultCoverOpacity}
                    onChange={(e) =>
                      onChange({ ...settings, defaultCoverOpacity: Number(e.target.value) })
                    }
                    className="flex-1 min-w-0 ttpod-range"
                  />
                  <span className="font-mono text-slate-600 w-9 text-right shrink-0 tabular-nums">
                    {settings.defaultCoverOpacity}%
                  </span>
                </div>

                <label className="flex items-center justify-center gap-2 w-full px-3 py-2 rounded-xl border border-dashed border-slate-300 hover:border-sky-500 hover:bg-sky-50/30 cursor-pointer transition-colors text-xs font-semibold text-slate-700">
                  <ImagePlus className="w-4 h-4 text-sky-600 shrink-0" />
                  <span>Chọn ảnh cover từ máy</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleDefaultCoverUpload}
                    className="sr-only"
                  />
                </label>

                {coverNotice && (
                  <p className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-700">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>{coverNotice}</span>
                  </p>
                )}

                {coverError && <p className="text-[11px] text-red-600">{coverError}</p>}
              </section>
            </>
          ) : drawerTab === 'effects' ? (
            <>
              <section className="space-y-2.5">
                <h3 className="text-xs font-semibold text-slate-900">Âm thanh &amp; Cảm biến</h3>

                {/* Button tap sound toggle */}
                <div className="rounded-xl tnhac-glass-3d-sub px-3 py-2.5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-8 h-8 rounded-lg bg-sky-50 border border-sky-200/80 flex items-center justify-center text-sky-600 shrink-0">
                      <Volume2 className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900">Âm thanh bấm nút</p>
                      <p className="text-[11px] text-slate-500 truncate">
                        Tiếng chạm nhẹ khi bấm nút và chọn bài
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={settings.buttonSoundsEnabled !== false}
                    aria-label="Bật tắt âm thanh bấm nút"
                    onClick={() => {
                      const nextEnabled = settings.buttonSoundsEnabled === false;
                      setUiSoundsEnabled(nextEnabled);
                      if (nextEnabled) {
                        playUiSound('toggle');
                      }
                      onChange({
                        ...settings,
                        buttonSoundsEnabled: nextEnabled,
                      });
                    }}
                    className={`relative inline-flex h-5 w-10 shrink-0 items-center rounded-full transition-colors ${
                      settings.buttonSoundsEnabled !== false ? 'bg-sky-600' : 'bg-slate-300'
                    }`}
                  >
                    <span
                      className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-xs transition-transform ${
                        settings.buttonSoundsEnabled !== false ? 'translate-x-5.5' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>

                {/* Shake-to-next-track toggle */}
                <div className="rounded-xl tnhac-glass-3d-sub px-3 py-2.5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-8 h-8 rounded-lg bg-pink-50 border border-pink-200/80 flex items-center justify-center text-pink-600 shrink-0">
                      <Dices className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900">Lắc chuyển bài</p>
                      <p className="text-[11px] text-slate-500 truncate">
                        Lắc thiết bị để chuyển bài tiếp theo như TTPod
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={settings.shakeToNextEnabled !== false}
                    aria-label="Bật tắt lắc chuyển bài"
                    onClick={() => {
                      const nextEnabled = settings.shakeToNextEnabled === false;
                      playUiSound('toggle');
                      if (nextEnabled && typeof window !== 'undefined') {
                        const dm = window.DeviceMotionEvent as unknown as {
                          requestPermission?: () => Promise<'granted' | 'denied'>;
                        };
                        if (typeof dm?.requestPermission === 'function') {
                          dm.requestPermission().catch(() => {});
                        }
                      }
                      onChange({
                        ...settings,
                        shakeToNextEnabled: nextEnabled,
                      });
                    }}
                    className={`relative inline-flex h-5 w-10 shrink-0 items-center rounded-full transition-colors ${
                      settings.shakeToNextEnabled !== false ? 'bg-sky-600' : 'bg-slate-300'
                    }`}
                  >
                    <span
                      className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-xs transition-transform ${
                        settings.shakeToNextEnabled !== false ? 'translate-x-5.5' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>

                {/* Haptic vibration mode toggle */}
                <div className="rounded-xl tnhac-glass-3d-sub px-3 py-2.5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-8 h-8 rounded-lg bg-emerald-50 border border-emerald-200/80 flex items-center justify-center text-emerald-600 shrink-0">
                      <Vibrate className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900">Chế độ rung</p>
                      <p className="text-[11px] text-slate-500 truncate">
                        Rung phản hồi khi lắc chuyển bài và bấm điều khiển
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={settings.hapticVibrateEnabled !== false}
                    aria-label="Bật tắt chế độ rung"
                    onClick={() => {
                      const nextEnabled = settings.hapticVibrateEnabled === false;
                      setUiHapticsEnabled(nextEnabled);
                      if (nextEnabled) {
                        triggerUiHaptic('toggle', { force: true });
                      }
                      playUiSound('toggle');
                      onChange({
                        ...settings,
                        hapticVibrateEnabled: nextEnabled,
                      });
                    }}
                    className={`relative inline-flex h-5 w-10 shrink-0 items-center rounded-full transition-colors ${
                      settings.hapticVibrateEnabled !== false ? 'bg-sky-600' : 'bg-slate-300'
                    }`}
                  >
                    <span
                      className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-xs transition-transform ${
                        settings.hapticVibrateEnabled !== false ? 'translate-x-5.5' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>

                {/* Menu & Button Haptic Toggle (allows keeping shake-only vibration) */}
                <div
                  className={`rounded-xl tnhac-glass-3d-sub px-3 py-2.5 flex items-center justify-between gap-3 transition-opacity ${
                    settings.hapticVibrateEnabled === false ? 'opacity-55' : ''
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-8 h-8 rounded-lg bg-amber-50 border border-amber-200/80 flex items-center justify-center text-amber-600 shrink-0">
                      <SlidersHorizontal className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900">Rung khi bấm menu</p>
                      <p className="text-[11px] text-slate-500 truncate">
                        Tắt để không rung khi mở menu, tab &amp; bấm nút
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={settings.menuHapticEnabled !== false}
                    aria-label="Bật tắt rung khi bấm menu"
                    onClick={() => {
                      const nextEnabled = settings.menuHapticEnabled === false;
                      setUiMenuHapticsEnabled(nextEnabled);
                      if (nextEnabled && settings.hapticVibrateEnabled !== false) {
                        triggerUiHaptic('toggle', { force: true });
                      }
                      playUiSound('toggle');
                      onChange({
                        ...settings,
                        menuHapticEnabled: nextEnabled,
                      });
                    }}
                    className={`relative inline-flex h-5 w-10 shrink-0 items-center rounded-full transition-colors ${
                      settings.menuHapticEnabled !== false ? 'bg-sky-600' : 'bg-slate-300'
                    }`}
                  >
                    <span
                      className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-xs transition-transform ${
                        settings.menuHapticEnabled !== false ? 'translate-x-5.5' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>
              </section>

              {/* Vibration Style Picker */}
              <section
                className={`space-y-2 pt-4 border-t-2 border-slate-300/85 transition-opacity ${
                  settings.hapticVibrateEnabled === false ? 'opacity-55' : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="text-xs font-semibold text-slate-900">Kiểu rung</h3>
                    <p className="text-[11px] text-slate-500 truncate">
                      {HAPTIC_STYLE_OPTIONS.find(
                        (opt) => opt.id === (settings.hapticVibrateStyle || 'standard')
                      )?.hint || 'Cân bằng'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const activeStyle: HapticVibrateStyle =
                        settings.hapticVibrateStyle || 'standard';
                      previewUiHapticStyle(activeStyle);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 bg-white text-[11px] font-medium text-slate-700 hover:border-emerald-400 hover:text-emerald-700 transition-colors shrink-0 whitespace-nowrap"
                  >
                    <Vibrate className="w-3 h-3" />
                    <span>Thử rung</span>
                  </button>
                </div>

                <div className="flex items-center gap-1.5 overflow-x-auto tnhac-hide-scrollbar pb-0.5">
                  {HAPTIC_STYLE_OPTIONS.map((opt) => {
                    const activeStyle: HapticVibrateStyle =
                      settings.hapticVibrateStyle || 'standard';
                    const isSelected = activeStyle === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setUiHapticStyle(opt.id);
                          previewUiHapticStyle(opt.id);
                          playUiSound('select');
                          onChange({
                            ...settings,
                            hapticVibrateStyle: opt.id,
                          });
                        }}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-2 text-[11px] transition-colors whitespace-nowrap shrink-0 ${
                          isSelected
                            ? 'border-emerald-600 bg-emerald-50 text-emerald-700 font-semibold'
                            : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className="inline-flex items-end gap-[2px] h-3 shrink-0"
                        >
                          {opt.id === 'gentle' ? (
                            <>
                              <span className="w-[2px] h-1.5 rounded-full bg-current opacity-65" />
                              <span className="w-[2px] h-2 rounded-full bg-current" />
                            </>
                          ) : opt.id === 'standard' ? (
                            <>
                              <span className="w-[2px] h-2 rounded-full bg-current opacity-75" />
                              <span className="w-[2px] h-3 rounded-full bg-current" />
                              <span className="w-[2px] h-2 rounded-full bg-current opacity-75" />
                            </>
                          ) : opt.id === 'crisp' ? (
                            <>
                              <span className="w-[2px] h-2.5 rounded-full bg-current" />
                              <span className="w-[2px] h-1 rounded-full bg-current opacity-35" />
                              <span className="w-[2px] h-2.5 rounded-full bg-current" />
                            </>
                          ) : opt.id === 'strong' ? (
                            <>
                              <span className="w-[2.5px] h-2.5 rounded-full bg-current" />
                              <span className="w-[2.5px] h-3 rounded-full bg-current" />
                              <span className="w-[2.5px] h-3 rounded-full bg-current" />
                            </>
                          ) : (
                            <>
                              <span className="w-[2px] h-1.5 rounded-full bg-current opacity-75" />
                              <span className="w-[2px] h-3 rounded-full bg-current" />
                              <span className="w-[2px] h-2 rounded-full bg-current" />
                              <span className="w-[2px] h-1 rounded-full bg-current opacity-60" />
                            </>
                          )}
                        </span>
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </section>
            </>
          ) : drawerTab === 'utilities' ? (
            <>
              {/* 3D Clear Glass */}
              <section className="grid grid-cols-1 gap-2">
                <div className="rounded-xl tnhac-glass-3d-sub px-3 py-2.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900">Kính trong 3D</p>
                      <p className="text-[11px] text-slate-500 truncate">
                        Viền kính nổi trong suốt cho giao diện
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={settings.glass3dEnabled !== false}
                      aria-label="Bật tắt hiệu ứng kính trong 3D"
                      onClick={() => {
                        playUiSound('toggle');
                        onChange({
                          ...settings,
                          glass3dEnabled: settings.glass3dEnabled === false,
                        });
                      }}
                      className={`relative inline-flex h-5 w-10 shrink-0 items-center rounded-full transition-colors ${
                        settings.glass3dEnabled !== false ? 'bg-sky-600' : 'bg-slate-300'
                      }`}
                    >
                      <span
                        className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-xs transition-transform ${
                          settings.glass3dEnabled !== false ? 'translate-x-5.5' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>

                  <div className="pt-2 border-t border-slate-300/80 flex items-center gap-2.5 text-[11px]">
                    <span className="font-medium text-slate-700 shrink-0 whitespace-nowrap">
                      Độ đục kính mini bar
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={95}
                      value={settings.miniBarGlassOpacity ?? 24}
                      onChange={(e) =>
                        onChange({
                          ...settings,
                          miniBarGlassOpacity: Number(e.target.value),
                        })
                      }
                      className="flex-1 min-w-0 ttpod-range"
                    />
                    <span className="font-mono text-slate-600 w-9 text-right shrink-0 tabular-nums">
                      {settings.miniBarGlassOpacity ?? 24}%
                    </span>
                  </div>
                </div>
              </section>

              {/* Widget: compact preview + single-line background opacity */}
              <section className="space-y-2 pt-4 border-t-2 border-slate-300/85">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <KnittedYarnBallIcon className="w-4 h-4 shrink-0" />
                    <h3 className="text-xs font-semibold text-slate-900 truncate">
                      Widget
                    </h3>
                  </div>
                </div>

                {/* Compact Live Interactive Widget Preview */}
                <div
                  style={
                    settings.wallpaperUrl
                      ? {
                          backgroundImage: `url(${settings.wallpaperUrl})`,
                          backgroundSize: 'cover',
                          backgroundPosition: 'center',
                        }
                      : undefined
                  }
                  className={`tnhac-widget-preview-3d relative rounded-xl border border-slate-200/80 px-2 py-1.5 flex items-center justify-center overflow-hidden min-h-[96px] ${
                    settings.wallpaperUrl ? '' : 'tnhac-glass-preview-stage'
                  }`}
                >
                  <div className="scale-[0.86] origin-center">
                    <KnittedPlayerWidget
                      variant="preview"
                      track={currentTrack}
                      appearance={settings}
                      isPlaying={isPlaying}
                      currentTime={previewCurrentTime}
                      duration={duration}
                      onTogglePlay={onTogglePlay ?? (() => {})}
                      onPrev={onPrev ?? (() => {})}
                      onNext={onNext ?? (() => {})}
                    />
                  </div>
                </div>

                {/* Widget Background Opacity Slider */}
                <div className="flex items-center gap-2.5 text-[11px]">
                  <span className="font-medium text-slate-700 w-[96px] shrink-0 whitespace-nowrap">
                    Mờ nền widget
                  </span>
                  <input
                    type="range"
                    min={6}
                    max={75}
                    value={settings.widgetGlassOpacity ?? 22}
                    onChange={(e) =>
                      onChange({
                        ...settings,
                        widgetGlassOpacity: Number(e.target.value),
                      })
                    }
                    className="flex-1 min-w-0 ttpod-range"
                  />
                  <span className="font-mono text-slate-600 w-9 text-right shrink-0 tabular-nums">
                    {settings.widgetGlassOpacity ?? 22}%
                  </span>
                </div>
              </section>

              {/* Spectrum Bar Color & Opacity */}
              <section className="space-y-2 pt-4 border-t-2 border-slate-300/85">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-slate-900">Sóng cột trên ảnh bìa</h3>
                  <button
                    type="button"
                    onClick={() =>
                      onChange({
                        ...settings,
                        visualizerBarColor: '#0ea5e9',
                        visualizerBarOpacity: 72,
                      })
                    }
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md border border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-50 transition-colors shrink-0"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Mặc định</span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {VISUALIZER_BAR_COLOR_PRESETS.map((preset) => {
                    const activeColor = (settings.visualizerBarColor || '#0ea5e9').toLowerCase();
                    const isSelected = activeColor === preset.id.toLowerCase();
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() =>
                          onChange({ ...settings, visualizerBarColor: preset.id })
                        }
                        aria-label={preset.label}
                        title={preset.label}
                        className={`w-6 h-6 rounded-md border transition-transform ${
                          isSelected
                            ? 'border-slate-900 ring-2 ring-sky-500/40 scale-105'
                            : 'border-slate-300 hover:scale-105'
                        }`}
                        style={{ backgroundColor: preset.id }}
                      />
                    );
                  })}
                  <label
                    className="inline-flex items-center gap-1 px-2 h-6 rounded-md border border-slate-200 bg-white text-[11px] font-medium text-slate-700 hover:border-sky-400 cursor-pointer transition-colors"
                    title="Chọn màu tùy ý"
                  >
                    <input
                      type="color"
                      aria-label="Chọn màu sóng cột tùy ý"
                      value={settings.visualizerBarColor || '#0ea5e9'}
                      onChange={(e) =>
                        onChange({ ...settings, visualizerBarColor: e.target.value })
                      }
                      className="w-3.5 h-3.5 rounded-xs border-0 bg-transparent p-0 cursor-pointer"
                    />
                    <span>Khác</span>
                  </label>
                </div>

                <div className="flex items-center gap-2.5 text-[11px]">
                  <span className="font-medium text-slate-700 w-[104px] shrink-0 whitespace-nowrap">
                    Độ đục sóng cột
                  </span>
                  <input
                    type="range"
                    min={10}
                    max={100}
                    value={settings.visualizerBarOpacity ?? 72}
                    onChange={(e) =>
                      onChange({
                        ...settings,
                        visualizerBarOpacity: Number(e.target.value),
                      })
                    }
                    className="flex-1 min-w-0 ttpod-range"
                  />
                  <span className="font-mono text-slate-600 w-9 text-right shrink-0 tabular-nums">
                    {settings.visualizerBarOpacity ?? 72}%
                  </span>
                </div>
              </section>

              {/* Seekbar Character Style Picker: single horizontal row, single-line text */}
              <section className="space-y-2 pt-4 border-t-2 border-slate-300/85">
                <h3 className="text-xs font-semibold text-slate-900">
                  Nhân vật thanh trượt &amp; cuộn
                </h3>

                <div className="flex items-center gap-1.5 overflow-x-auto tnhac-hide-scrollbar pb-0.5">
                  {SEEKBAR_MARIO_OPTIONS.map((opt) => {
                    const activeId = settings.seekbarMarioStyle || 'pixel-mario';
                    const isSelected = activeId === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          playUiSound('tap');
                          onChange({ ...settings, seekbarMarioStyle: opt.id });
                        }}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-2 text-[11px] transition-colors whitespace-nowrap shrink-0 ${
                          isSelected
                            ? 'border-sky-600 bg-sky-50 text-sky-700 font-semibold'
                            : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                        }`}
                      >
                        <SeekbarRunnerIcon styleId={opt.id} size={18} />
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Cute Playlist Scrollbar Style Picker: single horizontal row, single-line text */}
              <section className="space-y-2 pt-4 border-t-2 border-slate-300/85">
                <h3 className="text-xs font-semibold text-slate-900">
                  Thanh cuộn danh sách bài hát
                </h3>

                <div className="flex items-center gap-1.5 overflow-x-auto tnhac-hide-scrollbar pb-0.5">
                  {PLAYLIST_SCROLLBAR_OPTIONS.map((opt) => {
                    const activeId = settings.playlistScrollbarStyle || 'cute-cat';
                    const isSelected = activeId === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          playUiSound('tap');
                          onChange({ ...settings, playlistScrollbarStyle: opt.id });
                        }}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-2 text-[11px] transition-colors whitespace-nowrap shrink-0 ${
                          isSelected
                            ? 'border-pink-500 bg-pink-50 text-pink-700 font-semibold'
                            : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                        }`}
                      >
                        <PlaylistScrollbarIcon
                          styleId={opt.id}
                          marioStyle={settings.seekbarMarioStyle}
                          size={18}
                        />
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Interface Style & Color Theme ("Giao diện") */}
              <section className="space-y-2.5 pt-4 border-t-2 border-slate-300/85">
                <h3 className="text-xs font-semibold text-slate-900">Giao diện</h3>

                <div className="space-y-1.5">
                  <p className="text-[11px] font-medium text-slate-500">Kiểu nút phát</p>
                  <div className="grid grid-cols-2 gap-1.5">
                    {PLAY_BUTTON_OPTIONS.map((opt) => {
                      const activeId = settings.playButtonStyle || 'cat-paw';
                      const isSelected = activeId === opt.id;
                      const resolvedPalette = getUiThemePalette(resolveUiColor(settings));
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            playUiSound('tap');
                            onChange({ ...settings, playButtonStyle: opt.id });
                          }}
                          className={`flex items-center justify-center gap-2 rounded-lg border px-2.5 py-2 text-xs transition-colors whitespace-nowrap ${
                            isSelected
                              ? resolvedPalette.swatchRing
                              : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                          }`}
                        >
                          <PlayButtonStylePreviewIcon styleId={opt.id} className="w-5 h-5 shrink-0" />
                          <span className="truncate">{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] font-medium text-slate-500">Màu giao diện</p>
                    <span className="text-[10px] text-slate-400">
                      {(settings.uiThemeColor || 'auto') === 'auto'
                        ? (settings.playButtonStyle || 'cat-paw') === 'cat-paw'
                          ? 'Đang dùng: Hồng phấn'
                          : 'Đang dùng: Xanh dương'
                        : UI_THEME_COLOR_OPTIONS.find((o) => o.id === settings.uiThemeColor)?.label}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {UI_THEME_COLOR_OPTIONS.map((opt) => {
                      const activeColor: UiThemeColor = settings.uiThemeColor || 'auto';
                      const isSelected = activeColor === opt.id;
                      const swatchDotClass =
                        opt.id === 'auto'
                          ? 'bg-gradient-to-tr from-pink-500 to-sky-500'
                          : opt.id === 'pink'
                            ? 'bg-pink-500'
                            : opt.id === 'sky'
                              ? 'bg-sky-600'
                              : opt.id === 'violet'
                                ? 'bg-violet-600'
                                : opt.id === 'emerald'
                                  ? 'bg-emerald-600'
                                  : 'bg-amber-600';
                      const activeBtnClass =
                        opt.id === 'auto'
                          ? getUiThemePalette(resolveUiColor(settings)).swatchRing
                          : getUiThemePalette(opt.id).swatchRing;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            playUiSound('tap');
                            onChange({ ...settings, uiThemeColor: opt.id });
                          }}
                          className={`flex items-center justify-center gap-1.5 rounded-lg border px-2 py-1.5 text-[11px] transition-colors whitespace-nowrap ${
                            isSelected
                              ? activeBtnClass
                              : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                          }`}
                        >
                          <span
                            aria-hidden="true"
                            className={`w-3 h-3 rounded-full shrink-0 border border-white shadow-2xs ${swatchDotClass}`}
                          />
                          <span className="truncate">{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </section>

              {/* Header Scrolling Ticker (.txt file or manual input) */}
              <section className="space-y-2 pt-4 border-t-2 border-slate-300/85">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-slate-900">
                    Chữ chạy tiêu đề (.txt / Tự nhập)
                  </h3>
                  {settings.marqueeTxtLines && settings.marqueeTxtLines.length > 0 && (
                    <button
                      type="button"
                      onClick={clearTickerTxt}
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md border border-rose-200 text-rose-600 hover:bg-rose-50 transition-colors shrink-0"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Xóa</span>
                    </button>
                  )}
                </div>

                <textarea
                  rows={2}
                  value={manualTickerInput}
                  onChange={(e) => setManualTickerInput(e.target.value)}
                  placeholder={'Mỗi dòng 1 câu, ví dụ:\n"Chúc bạn nghe nhạc vui vẻ"'}
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 bg-white text-slate-900 focus:outline-none focus:border-sky-600 resize-y leading-snug"
                />

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={applyManualTicker}
                    className="py-1.5 px-2.5 text-[11px] font-semibold rounded-lg bg-sky-600 text-white hover:bg-sky-700 transition-colors truncate"
                  >
                    Áp dụng chữ nhập
                  </button>
                  <label className="flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-dashed border-slate-300 hover:border-sky-500 hover:bg-sky-50/30 cursor-pointer transition-colors text-[11px] font-medium text-slate-700">
                    <FileText className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                    <span className="truncate">Chọn tệp .txt</span>
                    <input
                      type="file"
                      accept=".txt,text/plain"
                      onChange={handleTickerTxtUpload}
                      className="sr-only"
                    />
                  </label>
                </div>

                {settings.marqueeTxtLines && settings.marqueeTxtLines.length > 0 && (
                  <div className="rounded-lg border border-slate-200 bg-slate-50/80 px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-medium text-slate-700 truncate">
                      {settings.marqueeTxtFileName || 'Nội dung đã chọn'}
                    </span>
                    <span className="font-mono text-sky-700 shrink-0">
                      {settings.marqueeTxtLines.length} dòng
                    </span>
                  </div>
                )}

                {txtNotice && (
                  <p className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-700">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>{txtNotice}</span>
                  </p>
                )}

                {txtError && <p className="text-[11px] text-red-600">{txtError}</p>}
              </section>
            </>
          ) : drawerTab === 'admin' ? (
            <section className="space-y-3">
              <div className="rounded-xl border border-slate-200 bg-slate-50/75 p-3 space-y-1.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                  <Shield className="w-4 h-4 text-sky-600 shrink-0" />
                  <span>Quản trị kho nhạc &amp; Backblaze B2</span>
                </div>
                <p className="text-[11px] text-slate-600 leading-relaxed">
                  Tải nhạc lên, nhận diện cover, chỉnh sửa thông tin và đồng bộ trực tiếp trên Backblaze B2.
                </p>
                <div className="pt-1.5 border-t border-slate-200/70 space-y-1 text-[11px] text-slate-500">
                  <p>
                    Trạng thái:{' '}
                    <span className="font-semibold text-slate-800">
                      {adminAuthenticated ? `Đã đăng nhập (${adminUsername || 'admin'})` : 'Chưa đăng nhập'}
                    </span>
                  </p>
                  {adminAuthenticated && (
                    <p className="flex items-center gap-1.5">
                      <Cloud className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                      <span>
                        B2:{' '}
                        {b2Status.configured
                          ? `Đã kết nối (${b2Status.bucketName})`
                          : 'Chưa kết nối'}
                      </span>
                    </p>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenAdmin();
                }}
                className="w-full py-2.5 px-4 text-xs sm:text-sm font-semibold rounded-xl bg-sky-600 text-white hover:bg-sky-700 transition-colors"
              >
                {adminAuthenticated ? 'Mở bảng Quản trị kho nhạc' : 'Đăng nhập Quản trị'}
              </button>
            </section>
          ) : (
            <section className="space-y-3">
              <div className="space-y-0.5">
                <h3 className="text-xs font-semibold text-slate-900">Thông tin</h3>
                <p className="text-[11px] text-slate-600">
                  • Trình Phát nhạc offline hỗ trợ hiển thị lời bài hát.
                </p>
              </div>

              <div className="rounded-xl border border-slate-200/80 bg-white/70 divide-y divide-slate-200/70">
                <div className="flex items-center justify-between gap-2 px-3 py-2">
                  <a
                    href={INFO_FACEBOOK_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => handleOpenExternalInfoLink(e, INFO_FACEBOOK_URL)}
                    className="min-w-0 flex items-center gap-2 text-xs font-semibold text-sky-700 hover:underline truncate"
                  >
                    <UserRound className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">Facebook · truongalone</span>
                    <ExternalLink className="w-3 h-3 shrink-0" />
                  </a>
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await copyInfoText(INFO_FACEBOOK_URL);
                      if (!ok) return;
                      setCopiedInfoKey('fb');
                      window.setTimeout(() => {
                        setCopiedInfoKey((prev) => (prev === 'fb' ? null : prev));
                      }, 1800);
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 transition-colors shrink-0"
                  >
                    {copiedInfoKey === 'fb' ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-600" />
                        <span className="text-emerald-700">Đã chép</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>Chép</span>
                      </>
                    )}
                  </button>
                </div>

                <div className="flex items-center justify-between gap-2 px-3 py-2">
                  <a
                    href={INFO_MESSENGER_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => handleOpenExternalInfoLink(e, INFO_MESSENGER_URL)}
                    className="min-w-0 flex items-center gap-2 text-xs font-semibold text-sky-700 hover:underline truncate"
                  >
                    <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">Messenger · truongalone</span>
                    <ExternalLink className="w-3 h-3 shrink-0" />
                  </a>
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await copyInfoText(INFO_MESSENGER_URL);
                      if (!ok) return;
                      setCopiedInfoKey('messenger');
                      window.setTimeout(() => {
                        setCopiedInfoKey((prev) => (prev === 'messenger' ? null : prev));
                      }, 1800);
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 transition-colors shrink-0"
                  >
                    {copiedInfoKey === 'messenger' ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-600" />
                        <span className="text-emerald-700">Đã chép</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>Chép</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div className="pt-3.5 border-t-2 border-slate-300/85 space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-slate-600">
                    <HeartHandshake className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    <span>Cúng giường · Bim bim, kẹo, bánh</span>
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2.5 rounded-xl bg-sky-50/85 border border-sky-200/80 px-3 py-2.5">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold text-sky-800">{INFO_BANK_NAME}</p>
                    <p className="text-sm font-bold font-mono tracking-wide text-slate-900 tabular-nums select-all">
                      {INFO_BANK_ACCOUNT}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await copyInfoText(INFO_BANK_ACCOUNT);
                      if (!ok) return;
                      setCopiedInfoKey('bank');
                      window.setTimeout(() => {
                        setCopiedInfoKey((prev) => (prev === 'bank' ? null : prev));
                      }, 1800);
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold rounded-lg bg-sky-600 text-white hover:bg-sky-700 transition-colors whitespace-nowrap shrink-0"
                  >
                    {copiedInfoKey === 'bank' ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>Đã sao chép</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Sao chép STK</span>
                      </>
                    )}
                  </button>
                </div>

                <p className="text-[11px] font-medium text-slate-700">
                  Cảm ưn các khầy. Mình đớp😂
                </p>
              </div>
            </section>
          )}
        </div>

        <div className="px-4 py-2.5 border-t-2 border-slate-300/80 flex items-center justify-center bg-slate-50/70">
          <p className="text-[11px] font-medium text-slate-400 tracking-wide">
            Desided by Trường
          </p>
        </div>
      </aside>
    </div>
  );
});
