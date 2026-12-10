import {
  Check,
  CheckCircle2,
  Cloud,
  Copy,
  Disc3,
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
  Sparkles,
  Trash2,
  UserRound,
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
import type { AppearanceSettings, B2ConfigStatus, Track } from '../types/music';
import {
  KnittedPlayerWidget,
  KnittedYarnBallIcon,
  resolveWidgetWidth,
  WIDGET_SIZE_WIDTHS,
  type WidgetSizePreset,
} from './KnittedPlayerWidget';
import { SeekbarRunnerIcon, SEEKBAR_MARIO_OPTIONS } from './MarioSeekbar';
import { BUILTIN_DEFAULT_COVER, getDefaultCoverStyle } from './TrackCoverImage';
import { playUiSound, setUiSoundsEnabled } from '../utils/uiSounds';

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

const INFO_FACEBOOK_URL = 'http://facebook.com/truongalone';
const INFO_MESSENGER_URL = 'https://m.me/truongalone';
const INFO_BANK_NAME = 'MB Bank';
const INFO_BANK_ACCOUNT = '220011026789';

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
  const [drawerTab, setDrawerTab] = useState<'wallpaper' | 'cover' | 'utilities' | 'admin' | 'info'>('wallpaper');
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
    if (!open || drawerTab !== 'cover') return;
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
    if (!open || drawerTab !== 'cover') return;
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
      className="fixed inset-x-0 top-0 bottom-14 sm:inset-0 z-30 sm:z-50 flex justify-end bg-slate-900/25"
      onClick={onClose}
    >
      <aside
        className="w-full max-w-md tnhac-glass-3d-modal h-full flex flex-col"
        onClick={(e) => e.stopPropagation()}
        aria-label="Cài đặt TNhac"
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/50">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Cài đặt TNhac</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Ảnh nền, Ảnh cover, Hiệu ứng, Quản trị &amp; Info
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-white/50 transition-colors"
            aria-label="Đóng bảng cài đặt"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Sub-tabs inside Cài đặt */}
        <div className="px-6 pt-4">
          <div className="grid grid-cols-5 gap-1 p-1 rounded-xl tnhac-glass-3d-sub">
            <button
              type="button"
              onClick={() => setDrawerTab('wallpaper')}
              className={`inline-flex items-center justify-center gap-1 py-2 px-1 text-[10.5px] sm:text-[11px] font-semibold rounded-lg transition-colors whitespace-nowrap ${
                drawerTab === 'wallpaper'
                  ? 'bg-white text-sky-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Palette className="w-3.5 h-3.5 shrink-0" />
              <span>Ảnh nền</span>
            </button>
            <button
              type="button"
              onClick={() => setDrawerTab('cover')}
              className={`inline-flex items-center justify-center gap-1 py-2 px-1 text-[10.5px] sm:text-[11px] font-semibold rounded-lg transition-colors whitespace-nowrap ${
                drawerTab === 'cover'
                  ? 'bg-white text-sky-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Disc3 className="w-3.5 h-3.5 shrink-0" />
              <span>Cover</span>
            </button>
            <button
              type="button"
              onClick={() => setDrawerTab('utilities')}
              className={`inline-flex items-center justify-center gap-1 py-2 px-1 text-[10.5px] sm:text-[11px] font-semibold rounded-lg transition-colors whitespace-nowrap ${
                drawerTab === 'utilities'
                  ? 'bg-white text-sky-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span>Hiệu ứng</span>
            </button>
            <button
              type="button"
              onClick={() => setDrawerTab('admin')}
              className={`inline-flex items-center justify-center gap-1 py-2 px-1 text-[10.5px] sm:text-[11px] font-semibold rounded-lg transition-colors whitespace-nowrap ${
                drawerTab === 'admin'
                  ? 'bg-white text-sky-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Shield className="w-3.5 h-3.5 shrink-0" />
              <span>Quản trị</span>
            </button>
            <button
              type="button"
              onClick={() => setDrawerTab('info')}
              className={`inline-flex items-center justify-center gap-1 py-2 px-1 text-[10.5px] sm:text-[11px] font-semibold rounded-lg transition-colors whitespace-nowrap ${
                drawerTab === 'info'
                  ? 'bg-white text-sky-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Info className="w-3.5 h-3.5 shrink-0" />
              <span>Info</span>
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {drawerTab === 'wallpaper' ? (
            <>
              {/* Wallpaper presets */}
              <section className="space-y-3">
                <h3 className="text-sm font-semibold text-slate-900">Chọn mẫu nền</h3>
                <div className="grid grid-cols-2 gap-3">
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
                        className={`group text-left rounded-xl border p-2 transition-colors ${
                          isActive
                            ? 'border-sky-600 ring-1 ring-sky-600 bg-sky-50/40'
                            : 'border-slate-200 hover:border-slate-300 bg-white'
                        }`}
                      >
                        <div className="w-full aspect-video rounded-lg overflow-hidden border border-slate-100 bg-slate-100/80 mb-2">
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
                            <div className="w-full h-full bg-white flex items-center justify-center text-xs text-slate-400">
                              #FFFFFF
                            </div>
                          )}
                        </div>
                        <span className="block text-xs font-medium text-slate-800 truncate">
                          {preset.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Upload custom image */}
              <section className="space-y-3 pt-4 border-t border-slate-100">
                <h3 className="text-sm font-semibold text-slate-900">Tải ảnh nền từ máy</h3>
                <label className="flex items-center justify-center gap-2 w-full px-4 py-3 rounded-xl border border-dashed border-slate-300 hover:border-sky-500 hover:bg-sky-50/30 cursor-pointer transition-colors text-sm font-medium text-slate-700">
                  <ImagePlus className="w-4 h-4 text-sky-600" />
                  <span>Chọn ảnh nền cá nhân (JPG, PNG, WEBP)</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleFileUpload}
                    className="sr-only"
                  />
                </label>

                <div className="flex gap-2">
                  <input
                    type="url"
                    value={urlInput}
                    onChange={(e) => setUrlInput(e.target.value)}
                    placeholder="Hoặc dán liên kết ảnh https://..."
                    className="flex-1 px-3 py-2 text-sm rounded-lg border border-slate-200 focus:outline-none focus:border-sky-600 bg-white text-slate-900"
                  />
                  <button
                    type="button"
                    onClick={applyCustomUrl}
                    className="px-4 py-2 text-xs font-medium rounded-lg bg-slate-900 text-white hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                  >
                    Áp dụng
                  </button>
                </div>

                {wallpaperNotice && (
                  <p className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>{wallpaperNotice}</span>
                  </p>
                )}

                {isCustomPersonalImage && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 flex items-center gap-3">
                    <img
                      src={settings.wallpaperUrl}
                      alt="Ảnh nền đã chọn"
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      className="w-20 h-12 rounded-lg object-cover border border-slate-200 shrink-0 bg-white"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-slate-800 truncate">
                        {settings.wallpaperUrl.startsWith('data:')
                          ? selectedFileName || 'Ảnh cá nhân từ máy'
                          : 'Đã chọn ảnh từ liên kết'}
                      </p>
                      <p className="text-[11px] text-slate-500 truncate">
                        Ảnh nền đang được hiển thị phía sau trình phát
                      </p>
                    </div>
                  </div>
                )}

                {uploadError && <p className="text-xs text-red-600">{uploadError}</p>}
              </section>

              {/* Transparency & Glass Sliders */}
              <section className="space-y-5 pt-4 border-t border-slate-100">
                <h3 className="text-sm font-semibold text-slate-900">
                  Độ trong suốt & Hiệu ứng kính
                </h3>

                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700">Độ phủ màn trắng trên ảnh nền</span>
                    <span className="font-mono text-slate-600">{settings.whiteVeilOpacity}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={settings.whiteVeilOpacity}
                    onChange={(e) =>
                      onChange({ ...settings, whiteVeilOpacity: Number(e.target.value) })
                    }
                    className="w-full ttpod-range"
                  />
                  <p className="text-xs text-slate-400">
                    0% hiển thị rõ toàn bộ ảnh nền · 100% phủ trắng hoàn toàn
                  </p>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700">Độ đục khung trình phát nhạc</span>
                    <span className="font-mono text-slate-600">{settings.surfaceOpacity}%</span>
                  </div>
                  <input
                    type="range"
                    min={35}
                    max={100}
                    value={settings.surfaceOpacity}
                    onChange={(e) =>
                      onChange({ ...settings, surfaceOpacity: Number(e.target.value) })
                    }
                    className="w-full ttpod-range"
                  />
                  <p className="text-xs text-slate-400">
                    Giảm độ đục để các khung danh sách và sóng nhạc trở nên trong suốt hơn
                  </p>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700">
                      Độ đục Tab &amp; Trình phát thu nhỏ
                    </span>
                    <span className="font-mono text-slate-600">{settings.barOpacity}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={settings.barOpacity}
                    onChange={(e) =>
                      onChange({ ...settings, barOpacity: Number(e.target.value) })
                    }
                    className="w-full ttpod-range"
                  />
                  <p className="text-xs text-slate-400">
                    Chỉnh độ trong suốt của trình phát thu nhỏ ở danh sách và thanh tab ở cuối
                  </p>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700">Độ mờ kính (Backdrop Blur)</span>
                    <span className="font-mono text-slate-600">{settings.blurAmount} px</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={24}
                    value={settings.blurAmount}
                    onChange={(e) =>
                      onChange({ ...settings, blurAmount: Number(e.target.value) })
                    }
                    className="w-full ttpod-range"
                  />
                </div>
              </section>
            </>
          ) : drawerTab === 'utilities' ? (
            <>
              {/* 3D Clear Glass & Button Sound Effects Toggles */}
              <section className="space-y-2.5">
                <div className="rounded-xl tnhac-glass-3d-sub px-3.5 py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900">
                      Hiệu ứng kính trong 3D
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Bật viền kính nổi 3D trong suốt cho toàn bộ giao diện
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
                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                      settings.glass3dEnabled !== false ? 'bg-sky-600' : 'bg-slate-300'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                        settings.glass3dEnabled !== false ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>

                <div className="rounded-xl tnhac-glass-3d-sub px-3.5 py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900">
                      Âm thanh bấm nút
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Phát tiếng chạm nhẹ khi bấm nút điều khiển và chọn bài hát
                    </p>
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
                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                      settings.buttonSoundsEnabled !== false ? 'bg-sky-600' : 'bg-slate-300'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                        settings.buttonSoundsEnabled !== false ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>
              </section>

              {/* 3D Transparent Glass Widget Preview, Resizer & Controls */}
              <section className="space-y-3.5 pt-4 border-t border-slate-100">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <KnittedYarnBallIcon className="w-5 h-5 shrink-0" />
                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold text-slate-900">
                        Widget kính 3D trong suốt
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Nền trong suốt viền kính 3D, thu gọn kích thước &amp; xem trước trực tiếp
                      </p>
                    </div>
                  </div>
                  <span className="text-[11px] font-mono font-semibold text-sky-700 shrink-0 tabular-nums">
                    {resolveWidgetWidth(settings)} px
                  </span>
                </div>

                {/* Live Interactive Widget Preview Stage */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-medium text-slate-600">
                    <span>Xem trước widget</span>
                    <span className="font-mono text-slate-500">
                      Độ mờ nền: {settings.widgetGlassOpacity ?? 22}%
                    </span>
                  </div>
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
                    className={`tnhac-widget-preview-3d relative rounded-2xl border border-slate-200/80 p-4 flex items-center justify-center overflow-hidden min-h-[178px] ${
                      settings.wallpaperUrl ? '' : 'tnhac-glass-preview-stage'
                    }`}
                  >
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
                      onCycleSize={() => {
                        const curW = resolveWidgetWidth(settings);
                        const nextPreset: WidgetSizePreset =
                          curW <= 240 ? 'medium' : curW <= 290 ? 'large' : 'compact';
                        onChange({
                          ...settings,
                          widgetSize: nextPreset,
                          widgetWidth: WIDGET_SIZE_WIDTHS[nextPreset],
                        });
                      }}
                    />
                  </div>
                </div>

                {/* Widget Size Presets */}
                <div className="space-y-2">
                  <span className="block text-xs font-medium text-slate-700">
                    Kích thước widget (thu gọn nhanh)
                  </span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'compact', label: 'Siêu gọn', width: WIDGET_SIZE_WIDTHS.compact },
                        { id: 'medium', label: 'Gọn vừa', width: WIDGET_SIZE_WIDTHS.medium },
                        { id: 'large', label: 'Tiêu chuẩn', width: WIDGET_SIZE_WIDTHS.large },
                      ] as const
                    ).map((preset) => {
                      const activeWidth = resolveWidgetWidth(settings);
                      const isSelected =
                        settings.widgetSize === preset.id &&
                        Math.abs(activeWidth - preset.width) <= 8;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() =>
                            onChange({
                              ...settings,
                              widgetSize: preset.id,
                              widgetWidth: preset.width,
                            })
                          }
                          className={`px-2 py-2 rounded-xl border text-center transition-colors ${
                            isSelected
                              ? 'border-sky-600 bg-sky-50 text-sky-700 font-semibold'
                              : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                          }`}
                        >
                          <span className="block text-xs">{preset.label}</span>
                          <span className="block text-[10px] font-mono text-slate-400">
                            {preset.width}px
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Fine Width Resizer Slider */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700">Chiều rộng widget</span>
                    <span className="font-mono text-slate-600 tabular-nums">
                      {resolveWidgetWidth(settings)} px
                    </span>
                  </div>
                  <input
                    type="range"
                    min={200}
                    max={360}
                    step={4}
                    value={resolveWidgetWidth(settings)}
                    onChange={(e) => {
                      const nextW = Number(e.target.value);
                      const nextSize: WidgetSizePreset =
                        nextW <= 242 ? 'compact' : nextW <= 290 ? 'medium' : 'large';
                      onChange({
                        ...settings,
                        widgetSize: nextSize,
                        widgetWidth: nextW,
                      });
                    }}
                    className="w-full ttpod-range"
                  />
                </div>

                {/* Glass Transparency Slider */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700">Độ trong suốt nền kính</span>
                    <span className="font-mono text-slate-600 tabular-nums">
                      {settings.widgetGlassOpacity ?? 22}%
                    </span>
                  </div>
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
                    className="w-full ttpod-range"
                  />
                </div>

                {/* Mini Bar Toggle + Glass Opacity Slider */}
                <div className="rounded-xl border border-slate-200 bg-slate-50/80 px-3.5 py-3 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-800">
                        Thanh phát thu nhỏ kính 3D
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Hiển thị khi chuyển sang Nhạc Online hoặc Danh sách
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={settings.knittedWidgetEnabled !== false}
                      onClick={() =>
                        onChange({
                          ...settings,
                          knittedWidgetEnabled: settings.knittedWidgetEnabled === false,
                        })
                      }
                      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                        settings.knittedWidgetEnabled !== false ? 'bg-sky-600' : 'bg-slate-300'
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                          settings.knittedWidgetEnabled !== false ? 'translate-x-6' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>

                  <div className="space-y-1.5 pt-2.5 border-t border-slate-200/70">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-700">Độ đục của kính (Thanh phát thu nhỏ)</span>
                      <span className="font-mono text-slate-600 tabular-nums">
                        {settings.miniBarGlassOpacity ?? 24}%
                      </span>
                    </div>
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
                      className="w-full ttpod-range"
                    />
                    <p className="text-[11px] text-slate-400">
                      0% kính trong suốt hoàn toàn · 95% kính mờ đục rõ chữ
                    </p>
                  </div>
                </div>

                <p className="text-[11px] text-slate-500 leading-relaxed">
                  Trên màn hình chính Android, giữ màn hình → Tiện ích / Widget để chọn{' '}
                  <span className="font-semibold text-slate-700">Trình Phát TNhạc · Đan len cute</span>{' '}
                  hoặc{' '}
                  <span className="font-semibold text-slate-700">Trình Phát TNhạc · Lời bài hát</span>
                  , có xem trước trực tiếp và kéo viền co dãn tùy ý.
                </p>
              </section>

              {/* Spectrum Bar Color & Opacity */}
              <section className="space-y-3 pt-4 border-t border-slate-100">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      Màu sắc &amp; độ trong suốt sóng cột
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Tùy chỉnh màu cột sóng nhạc và độ trong suốt hiển thị trên ảnh bìa
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onChange({
                        ...settings,
                        visualizerBarColor: '#0ea5e9',
                        visualizerBarOpacity: 72,
                      })
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium rounded-lg border border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-50 transition-colors shrink-0"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Mặc định</span>
                  </button>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700">Màu sóng cột</span>
                    <span className="font-mono text-slate-600 uppercase tabular-nums">
                      {settings.visualizerBarColor || '#0ea5e9'}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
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
                          className={`w-7 h-7 rounded-lg border transition-transform ${
                            isSelected
                              ? 'border-slate-900 ring-2 ring-sky-500/40 scale-105'
                              : 'border-slate-300 hover:scale-105'
                          }`}
                          style={{ backgroundColor: preset.id }}
                        />
                      );
                    })}
                    <label
                      className="inline-flex items-center gap-1.5 px-2.5 h-7 rounded-lg border border-slate-200 bg-white text-[11px] font-medium text-slate-700 hover:border-sky-400 cursor-pointer transition-colors"
                      title="Chọn màu tùy ý"
                    >
                      <input
                        type="color"
                        aria-label="Chọn màu sóng cột tùy ý"
                        value={settings.visualizerBarColor || '#0ea5e9'}
                        onChange={(e) =>
                          onChange({ ...settings, visualizerBarColor: e.target.value })
                        }
                        className="w-4 h-4 rounded-sm border-0 bg-transparent p-0 cursor-pointer"
                      />
                      <span>Tự chọn</span>
                    </label>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700">Độ trong suốt sóng cột</span>
                    <span className="font-mono text-slate-600 tabular-nums">
                      {settings.visualizerBarOpacity ?? 72}%
                    </span>
                  </div>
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
                    className="w-full ttpod-range"
                  />
                </div>
              </section>

              {/* Seekbar & Scrollbar Mario Character Style Picker */}
              <section className="space-y-3 pt-4 border-t border-slate-100">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    Icon Mario thanh trượt &amp; thanh cuộn
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Chọn nhân vật trên thanh tiến trình phát nhạc và thanh cuộn cột cờ
                  </p>
                </div>

                <div className="grid grid-cols-5 gap-1.5">
                  {SEEKBAR_MARIO_OPTIONS.map((opt) => {
                    const activeId = settings.seekbarMarioStyle || 'pixel-mario';
                    const isSelected = activeId === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          onChange({ ...settings, seekbarMarioStyle: opt.id })
                        }
                        className={`flex flex-col items-center justify-center gap-1 rounded-xl border px-1 py-2 text-center transition-colors ${
                          isSelected
                            ? 'border-sky-600 bg-sky-50 text-sky-700 font-semibold'
                            : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                        }`}
                      >
                        <SeekbarRunnerIcon styleId={opt.id} size={24} />
                        <span className="text-[10px] leading-tight whitespace-nowrap truncate max-w-full">
                          {opt.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Header Scrolling Ticker (.txt file or manual input) */}
              <section className="space-y-3 pt-4 border-t border-slate-100">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      Chữ chạy sau tên ứng dụng (.txt / Tự nhập)
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Chuyển lần lượt từng dòng (hoặc cụm trong dấu &quot; &quot;) sau tên ứng dụng
                    </p>
                  </div>
                  {settings.marqueeTxtLines && settings.marqueeTxtLines.length > 0 && (
                    <button
                      type="button"
                      onClick={clearTickerTxt}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 transition-colors shrink-0"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Xóa</span>
                    </button>
                  )}
                </div>

                {/* Manual Entry Option */}
                <div className="space-y-2">
                  <label className="block text-xs font-medium text-slate-700">
                    Tự nhập nội dung chữ chạy (mỗi dòng 1 câu)
                  </label>
                  <textarea
                    rows={3}
                    value={manualTickerInput}
                    onChange={(e) => setManualTickerInput(e.target.value)}
                    placeholder={'Ví dụ:\n"Chúc bạn nghe nhạc vui vẻ"\n"TNhạc lossless chất lượng cao"'}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white text-slate-900 focus:outline-none focus:border-sky-600 resize-y leading-relaxed"
                  />
                  <button
                    type="button"
                    onClick={applyManualTicker}
                    className="w-full py-2 px-3.5 text-xs font-semibold rounded-xl bg-sky-600 text-white hover:bg-sky-700 transition-colors"
                  >
                    Áp dụng chữ tự nhập
                  </button>
                </div>

                {/* Upload .txt Option */}
                <label className="flex items-center justify-center gap-2 w-full px-4 py-3 rounded-xl border border-dashed border-slate-300 hover:border-sky-500 hover:bg-sky-50/30 cursor-pointer transition-colors text-xs sm:text-sm font-medium text-slate-700">
                  <FileText className="w-4 h-4 text-sky-600 shrink-0" />
                  <span>Hoặc chọn tệp .txt chữ chạy</span>
                  <input
                    type="file"
                    accept=".txt,text/plain"
                    onChange={handleTickerTxtUpload}
                    className="sr-only"
                  />
                </label>

                {settings.marqueeTxtLines && settings.marqueeTxtLines.length > 0 && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3 space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-800 truncate">
                        {settings.marqueeTxtFileName || 'Nội dung đã chọn'}
                      </span>
                      <span className="font-mono text-sky-700 shrink-0">
                        {settings.marqueeTxtLines.length} dòng
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 line-clamp-2">
                      {settings.marqueeTxtLines.slice(0, 3).join(' · ')}
                    </p>
                  </div>
                )}

                {txtNotice && (
                  <p className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>{txtNotice}</span>
                  </p>
                )}

                {txtError && <p className="text-xs text-red-600">{txtError}</p>}
              </section>
            </>
          ) : drawerTab === 'cover' ? (
            <>
              {/* Fixed-frame Default Cover with Direct 2-Finger Pinch-Zoom & Drag Pan */}
              <section className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      Ảnh cover mặc định
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Hiển thị khi bài hát không có sẵn ảnh cover nhúng
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={resetDefaultCover}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium rounded-lg border border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-50 transition-colors shrink-0"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Mặc định</span>
                  </button>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3 space-y-2.5">
                  <div className="flex items-center justify-between text-[11px] text-slate-500">
                    <span className="inline-flex items-center gap-1 font-medium text-slate-700">
                      <Move className="w-3.5 h-3.5 text-sky-600" />
                      <span>Khung cố định</span>
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-slate-600">{settings.defaultCoverScale}%</span>
                      {(settings.defaultCoverScale !== 100 ||
                        settings.defaultCoverOffsetX !== 0 ||
                        settings.defaultCoverOffsetY !== 0) && (
                        <button
                          type="button"
                          onClick={resetCoverPositionOnly}
                          className="text-[11px] font-medium text-sky-700 hover:underline"
                        >
                          Căn giữa lại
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
                    className="relative w-full h-48 sm:h-52 rounded-2xl overflow-hidden border border-white/80 bg-[linear-gradient(45deg,#e2e8f0_25%,transparent_25%),linear-gradient(-45deg,#e2e8f0_25%,transparent_25%),linear-gradient(45deg,transparent_75%,#e2e8f0_75%),linear-gradient(-45deg,transparent_75%,#e2e8f0_75%)] bg-[length:16px_16px] bg-[position:0_0,0_8px,8px_-8px,-8px_0] bg-white shadow-[0_14px_28px_-8px_rgba(15,23,42,0.32)] touch-none select-none cursor-grab active:cursor-grabbing"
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
                    <div className="pointer-events-none absolute inset-0 rounded-2xl ring-1 ring-inset ring-slate-900/10" />
                  </div>

                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    Dùng 2 ngón tay chụm/mở để phóng to thu nhỏ và kéo trực tiếp trên ảnh để chọn vùng hiển thị trong khung cố định.
                  </p>

                  {coverFileName && (
                    <p className="text-[11px] text-slate-600 truncate">
                      Tệp đã chọn: <span className="font-medium">{coverFileName}</span>
                    </p>
                  )}
                </div>
              </section>

              {/* Cover Opacity Slider */}
              <section className="space-y-2 pt-4 border-t border-slate-100">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-800">Độ trong suốt ảnh cover</span>
                  <span className="font-mono text-slate-600">{settings.defaultCoverOpacity}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={settings.defaultCoverOpacity}
                  onChange={(e) =>
                    onChange({ ...settings, defaultCoverOpacity: Number(e.target.value) })
                  }
                  className="w-full ttpod-range"
                />
                <p className="text-xs text-slate-400">
                  Điều chỉnh độ trong suốt của ảnh cover khi hiển thị trên các kiểu sóng nhạc
                </p>
              </section>

              {/* Upload ONLY from device */}
              <section className="space-y-3 pt-4 border-t border-slate-100">
                <h3 className="text-sm font-semibold text-slate-900">Tải ảnh cover từ máy</h3>
                <label className="flex items-center justify-center gap-2 w-full px-4 py-3 rounded-xl border border-dashed border-slate-300 hover:border-sky-500 hover:bg-sky-50/30 cursor-pointer transition-colors text-sm font-medium text-slate-700">
                  <ImagePlus className="w-4 h-4 text-sky-600" />
                  <span>Chọn ảnh từ máy (JPG, PNG, WEBP)</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleDefaultCoverUpload}
                    className="sr-only"
                  />
                </label>

                {coverNotice && (
                  <p className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>{coverNotice}</span>
                  </p>
                )}

                {coverError && <p className="text-xs text-red-600">{coverError}</p>}
              </section>
            </>
          ) : drawerTab === 'admin' ? (
            <section className="space-y-4">
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <Shield className="w-4 h-4 text-sky-600" />
                  <span>Quản trị kho nhạc & Backblaze B2</span>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Tải nhạc mới lên, tự động nhận diện cover, chỉnh sửa thông tin, đổi tên tệp hoặc xóa bài hát đồng bộ trực tiếp trên Backblaze.com.
                </p>
                <div className="pt-2 space-y-1 text-xs text-slate-500">
                  <p>
                    Trạng thái đăng nhập:{' '}
                    <span className="font-medium text-slate-800">
                      {adminAuthenticated ? `Đã đăng nhập (${adminUsername || 'admin'})` : 'Chưa đăng nhập'}
                    </span>
                  </p>
                  {adminAuthenticated && (
                    <p className="flex items-center gap-1.5">
                      <Cloud className="w-3.5 h-3.5 text-sky-600" />
                      <span>
                        Backblaze B2:{' '}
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
                className="w-full py-2.5 px-4 text-sm font-semibold rounded-xl bg-sky-600 text-white hover:bg-sky-700 transition-colors"
              >
                {adminAuthenticated ? 'Mở bảng Quản trị kho nhạc' : 'Đăng nhập Quản trị'}
              </button>
            </section>
          ) : (
            <section className="space-y-5">
              <div className="space-y-1">
                <h3 className="text-sm font-semibold text-slate-900">Thông tin</h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  • Trình Phát nhạc offline hỗ trợ hiển thị lời bài hát.
                </p>
              </div>

              <div className="pt-4 border-t border-slate-100 space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
                  <UserRound className="w-4 h-4 text-sky-600 shrink-0" />
                  <span>Facebook</span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <a
                    href={INFO_FACEBOOK_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-sm font-semibold text-sky-700 hover:text-sky-800 hover:underline break-all"
                  >
                    <span>{INFO_FACEBOOK_URL}</span>
                    <ExternalLink className="w-3.5 h-3.5 shrink-0" />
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
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 transition-colors shrink-0"
                  >
                    {copiedInfoKey === 'fb' ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        <span className="text-emerald-700">Đã sao chép</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Sao chép</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div className="pt-4 border-t border-slate-100 space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
                  <MessageCircle className="w-4 h-4 text-sky-600 shrink-0" />
                  <span>Messenger</span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <a
                    href={INFO_MESSENGER_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-sm font-semibold text-sky-700 hover:text-sky-800 hover:underline break-all"
                  >
                    <span>{INFO_MESSENGER_URL}</span>
                    <ExternalLink className="w-3.5 h-3.5 shrink-0" />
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
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 transition-colors shrink-0"
                  >
                    {copiedInfoKey === 'messenger' ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        <span className="text-emerald-700">Đã sao chép</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Sao chép</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div className="pt-4 border-t border-slate-100 space-y-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
                    <HeartHandshake className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>Cúng giường</span>
                  </div>
                  <p className="text-xs font-medium text-slate-800">
                    Bim bim, kẹo, bánh xin gửi về:
                  </p>
                </div>

                <div className="flex items-center justify-between gap-3 rounded-xl bg-sky-50/80 border border-sky-200/80 px-3.5 py-3">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold text-sky-800">{INFO_BANK_NAME}</p>
                    <p className="text-base font-bold font-mono tracking-wide text-slate-900 tabular-nums select-all">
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
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-sky-600 text-white hover:bg-sky-700 transition-colors whitespace-nowrap shrink-0"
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

                <p className="text-xs font-medium text-slate-700">
                  Cảm ưn các khầy. Mình đớp😂
                </p>
              </div>
            </section>
          )}
        </div>

        <div className="px-6 py-3.5 border-t border-slate-100 flex items-center justify-center bg-slate-50/70">
          <p className="text-xs font-medium text-slate-400 tracking-wide">
            Desided by Trường
          </p>
        </div>
      </aside>
    </div>
  );
});
