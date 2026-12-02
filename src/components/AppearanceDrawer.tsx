import { Cloud, FileText, ImagePlus, Palette, Server, Shield, X } from 'lucide-react';
import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import type { AppearanceSettings, B2ConfigStatus } from '../types/music';
import {
  diagnoseServerUrlHint,
  getServerBaseUrl,
  normalizeServerUrl,
  parseServerUrlFromTxtContent,
  readJsonResponse,
  setServerBaseUrl,
} from '../utils/api';

interface AppearanceDrawerProps {
  open: boolean;
  onClose: () => void;
  settings: AppearanceSettings;
  onChange: (next: AppearanceSettings) => void;
  adminAuthenticated: boolean;
  adminUsername: string | null;
  b2Status: B2ConfigStatus;
  onOpenAdmin: () => void;
  onServerUrlChanged?: () => void;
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

export function AppearanceDrawer({
  open,
  onClose,
  settings,
  onChange,
  adminAuthenticated,
  adminUsername,
  b2Status,
  onOpenAdmin,
  onServerUrlChanged,
}: AppearanceDrawerProps) {
  const [drawerTab, setDrawerTab] = useState<'wallpaper' | 'admin'>('wallpaper');
  const [urlInput, setUrlInput] = useState(
    settings.wallpaperUrl.startsWith('http') ? settings.wallpaperUrl : ''
  );
  const [selectedFileName, setSelectedFileName] = useState('');
  const [wallpaperNotice, setWallpaperNotice] = useState('');
  const [uploadError, setUploadError] = useState('');
  const [serverUrlInput, setServerUrlInput] = useState(() => getServerBaseUrl());
  const [serverTesting, setServerTesting] = useState(false);
  const [serverStatus, setServerStatus] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const serverTxtInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setServerUrlInput(getServerBaseUrl());
    }
  }, [open]);

  const isPresetWallpaper = WALLPAPER_PRESETS.some((p) => p.url === settings.wallpaperUrl);
  const hasCustomWallpaper = Boolean(settings.wallpaperUrl) && !isPresetWallpaper;

  if (!open) return null;

  const verifyAndSaveServerUrl = async (rawUrl: string, sourceLabel?: string) => {
    setServerStatus(null);
    const trimmed = rawUrl.trim();
    if (!trimmed) {
      setServerBaseUrl('');
      onServerUrlChanged?.();
      setServerStatus({
        type: 'success',
        text: 'Đã xóa URL tùy chỉnh (dùng máy chủ mặc định cùng nguồn).',
      });
      return;
    }

    const hint = diagnoseServerUrlHint(trimmed);
    if (hint) {
      setServerStatus({
        type: 'error',
        text: hint,
      });
      return;
    }

    const normalized = normalizeServerUrl(trimmed);
    if (!normalized) {
      setServerStatus({
        type: 'error',
        text: 'Địa chỉ máy chủ không hợp lệ (ví dụ: https://ten-may-chu.com).',
      });
      return;
    }

    setServerUrlInput(normalized);
    setServerTesting(true);
    try {
      const res = await fetch(`${normalized}/api/health`, { cache: 'no-store' });
      const data = await readJsonResponse<{ ok?: boolean }>(res);
      if (!res.ok || !data.ok) {
        setServerStatus({
          type: 'error',
          text: 'Máy chủ phản hồi nhưng không đúng API của TNhac.',
        });
        return;
      }
      setServerBaseUrl(normalized);
      setServerUrlInput(normalized);
      onServerUrlChanged?.();
      setServerStatus({
        type: 'success',
        text: sourceLabel
          ? `Đã cập nhật tự động từ ${sourceLabel} & kết nối máy chủ: ${normalized}`
          : `Đã kết nối và lưu máy chủ: ${normalized}`,
      });
    } catch (err) {
      setServerBaseUrl(normalized);
      setServerUrlInput(normalized);
      setServerStatus({
        type: 'error',
        text:
          err instanceof Error && err.message && !/failed to fetch|networkerror/i.test(err.message)
            ? err.message
            : `Không thể kết nối tới địa chỉ này. Đã lưu URL${sourceLabel ? ` từ ${sourceLabel}` : ''} để thử lại khi có mạng.`,
      });
    } finally {
      setServerTesting(false);
    }
  };

  const handleSaveAndTestServerUrl = async () => {
    await verifyAndSaveServerUrl(serverUrlInput);
  };

  const handleImportServerTxt = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setServerStatus(null);
    try {
      const raw = await file.text();
      const extracted = parseServerUrlFromTxtContent(raw);
      if (!extracted) {
        setServerStatus({
          type: 'error',
          text: 'Tệp .txt chưa có địa chỉ máy chủ hợp lệ (ví dụ: https://ten-may-chu.com hoặc server_url=http://192.168.1.10:3000).',
        });
        return;
      }
      await verifyAndSaveServerUrl(extracted, file.name);
    } catch {
      setServerStatus({
        type: 'error',
        text: 'Không thể đọc tệp .txt đã chọn.',
      });
    }
  };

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
        setWallpaperNotice('Đã chọn ảnh nền cá nhân');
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

  return (
    <div
      className="fixed inset-x-0 top-0 bottom-14 sm:inset-0 z-40 sm:z-50 flex justify-end bg-slate-900/20 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <aside
        className="w-full max-w-md bg-white h-full border-l border-slate-200 shadow-xl flex flex-col"
        onClick={(e) => e.stopPropagation()}
        aria-label="Cài đặt TNhac"
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Cài đặt TNhac</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Ảnh nền tùy chỉnh độ trong suốt & Quản trị kho nhạc
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors"
            aria-label="Đóng bảng cài đặt"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Sub-tabs inside Cài đặt */}
        <div className="px-6 pt-4">
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100">
            <button
              type="button"
              onClick={() => setDrawerTab('wallpaper')}
              className={`inline-flex items-center justify-center gap-1.5 py-2 text-xs font-semibold rounded-lg transition-colors ${
                drawerTab === 'wallpaper'
                  ? 'bg-white text-sky-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Palette className="w-3.5 h-3.5" />
              <span>Ảnh nền & Trong suốt</span>
            </button>
            <button
              type="button"
              onClick={() => setDrawerTab('admin')}
              className={`inline-flex items-center justify-center gap-1.5 py-2 text-xs font-semibold rounded-lg transition-colors ${
                drawerTab === 'admin'
                  ? 'bg-white text-sky-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Shield className="w-3.5 h-3.5" />
              <span>Quản trị</span>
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
                          setUploadError('');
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
                        className={`group text-left rounded-xl border p-2 transition-all ${
                          isActive
                            ? 'border-sky-600 ring-1 ring-sky-600 bg-sky-50/40'
                            : 'border-slate-200 hover:border-slate-300 bg-white'
                        }`}
                      >
                        <div className="w-full aspect-video rounded-lg overflow-hidden border border-slate-100 bg-white mb-2">
                          {preset.url ? (
                            <img
                              src={preset.url}
                              alt={preset.label}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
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

                {hasCustomWallpaper && (
                  <div className="rounded-xl border border-sky-200 bg-sky-50/40 p-2.5 flex items-center gap-3">
                    <div className="w-20 h-12 rounded-lg overflow-hidden border border-slate-200 bg-white shrink-0">
                      <img
                        src={settings.wallpaperUrl}
                        alt="Ảnh nền cá nhân đã chọn"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-slate-900 truncate">
                        {selectedFileName ||
                          (settings.wallpaperUrl.startsWith('http')
                            ? 'Ảnh nền từ liên kết'
                            : 'Ảnh nền cá nhân đã chọn')}
                      </p>
                      <p className="text-[11px] text-sky-700 truncate">
                        Đang áp dụng làm ảnh nền
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedFileName('');
                        setWallpaperNotice('');
                        setUrlInput('');
                        onChange({ ...settings, wallpaperUrl: '' });
                      }}
                      className="px-2.5 py-1 text-[11px] font-medium rounded-lg border border-slate-200 bg-white text-slate-600 hover:text-rose-600 shrink-0"
                    >
                      Xóa ảnh
                    </button>
                  </div>
                )}

                <div className="flex gap-2">
                  <input
                    type="url"
                    value={urlInput}
                    onChange={(e) => {
                      setUrlInput(e.target.value);
                      if (wallpaperNotice === 'Đã chọn ảnh từ liên kết') {
                        setWallpaperNotice('');
                      }
                    }}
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
                  <p className="text-xs font-medium text-emerald-700">{wallpaperNotice}</p>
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
          ) : (
            <section className="space-y-4">
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <Shield className="w-4 h-4 text-sky-600" />
                  <span>Quản trị kho nhạc & Backblaze B2</span>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Tải nhạc mới lên, tự động nhận diện cover, chỉnh sửa thông tin, đổi tên tệp hoặc xóa bài hát đồng bộ trực tiếp trên Backblaze.com.
                </p>
                <div className="pt-2 space-y-1.5 text-xs text-slate-500">
                  <p>
                    Trạng thái đăng nhập:{' '}
                    <span
                      className={
                        adminAuthenticated
                          ? 'font-semibold text-emerald-700'
                          : 'font-medium text-slate-700'
                      }
                    >
                      {adminAuthenticated ? `Đã đăng nhập (${adminUsername || 'admin'})` : 'Chưa đăng nhập'}
                    </span>
                  </p>
                  <p className="flex items-center gap-1.5">
                    <Cloud
                      className={`w-3.5 h-3.5 ${
                        b2Status.configured ? 'text-emerald-600' : 'text-sky-600'
                      }`}
                    />
                    <span>
                      Trạng thái kết nối Backblaze B2:{' '}
                      <span
                        className={
                          b2Status.configured
                            ? 'font-semibold text-emerald-700'
                            : 'font-medium text-slate-700'
                        }
                      >
                        {b2Status.configured
                          ? `Đã kết nối (${b2Status.bucketName})`
                          : 'Chưa kết nối'}
                      </span>
                    </span>
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                  <Server className="w-4 h-4 text-sky-600" />
                  <span>Địa chỉ máy chủ (cho ứng dụng APK / từ xa)</span>
                </div>
                <input
                  type="url"
                  value={serverUrlInput}
                  onChange={(e) => setServerUrlInput(e.target.value)}
                  placeholder="https://ten-may-chu-tnhac.com"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 bg-slate-50/70 text-slate-900 focus:outline-none focus:border-sky-600"
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-400">
                    Để trống nếu chạy trực tiếp trên web máy chủ
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => serverTxtInputRef.current?.click()}
                      disabled={serverTesting}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-sky-200 bg-sky-50 text-sky-700 hover:bg-sky-100 disabled:opacity-60 whitespace-nowrap shrink-0"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>Cập nhật từ file .txt</span>
                    </button>
                    <input
                      ref={serverTxtInputRef}
                      type="file"
                      accept=".txt,text/plain"
                      onChange={handleImportServerTxt}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={handleSaveAndTestServerUrl}
                      disabled={serverTesting}
                      className="px-3 py-1.5 text-xs font-medium rounded-lg bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-60 shrink-0"
                    >
                      {serverTesting ? 'Đang kiểm tra...' : 'Lưu & Kiểm tra'}
                    </button>
                  </div>
                </div>
                {serverStatus && (
                  <p
                    className={`text-xs font-medium ${
                      serverStatus.type === 'success' ? 'text-emerald-700' : 'text-red-600'
                    }`}
                  >
                    {serverStatus.text}
                  </p>
                )}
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
          )}
        </div>

        {drawerTab === 'wallpaper' && (
          <div className="px-6 py-4 border-t border-slate-100 flex items-center justify-end bg-slate-50/70">
            <button
              type="button"
              onClick={() => {
                const trimmed = urlInput.trim();
                if (trimmed && trimmed !== settings.wallpaperUrl) {
                  applyCustomUrl();
                }
                onClose();
              }}
              className="px-5 py-2 text-xs font-semibold rounded-lg bg-sky-600 text-white hover:bg-sky-700 transition-colors shadow-xs"
            >
              Lưu
            </button>
          </div>
        )}
      </aside>
    </div>
  );
}
