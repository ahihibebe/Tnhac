import { ImagePlus, RotateCcw, Tag, Trash2, X } from 'lucide-react';
import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import type { AppearanceSettings, Track } from '../types/music';
import { TrackCoverImage } from './TrackCoverImage';

export interface TrackMetadataSavePayload {
  title: string;
  artist: string;
  album: string;
  coverChanged: boolean;
  coverUrl?: string;
  coverBlob?: Blob | null;
}

interface TrackEditModalProps {
  open: boolean;
  mode: 'tag' | 'cover';
  track: Track | null;
  appearance: AppearanceSettings;
  onClose: () => void;
  onModeChange: (mode: 'tag' | 'cover') => void;
  onSave: (track: Track, payload: TrackMetadataSavePayload) => Promise<void> | void;
}

async function compressCoverFile(file: File): Promise<{ blob: Blob; dataUrl: string }> {
  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Không thể đọc tệp ảnh.'));
      }
    };
    reader.onerror = () => reject(new Error('Không thể đọc tệp ảnh.'));
    reader.readAsDataURL(file);
  });

  if (file.size <= 240 * 1024) {
    return { blob: file, dataUrl: rawDataUrl };
  }

  return new Promise<{ blob: Blob; dataUrl: string }>((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const maxDim = 800;
        let width = img.naturalWidth || img.width;
        let height = img.naturalHeight || img.height;
        if (!width || !height) {
          resolve({ blob: file, dataUrl: rawDataUrl });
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
          resolve({ blob: file, dataUrl: rawDataUrl });
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const mime = file.type === 'image/png' ? 'image/webp' : 'image/jpeg';
        const dataUrl = canvas.toDataURL(mime, 0.85);
        canvas.toBlob(
          (compressedBlob) => {
            if (compressedBlob && compressedBlob.size < file.size) {
              resolve({ blob: compressedBlob, dataUrl });
            } else {
              resolve({ blob: file, dataUrl: rawDataUrl });
            }
          },
          mime,
          0.85
        );
      } catch {
        resolve({ blob: file, dataUrl: rawDataUrl });
      }
    };
    img.onerror = () => resolve({ blob: file, dataUrl: rawDataUrl });
    img.src = rawDataUrl;
  });
}

export function TrackEditModal({
  open,
  mode,
  track,
  appearance,
  onClose,
  onModeChange,
  onSave,
}: TrackEditModalProps) {
  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  const [album, setAlbum] = useState('');

  const [coverUrlInput, setCoverUrlInput] = useState('');
  const [pendingCoverPreview, setPendingCoverPreview] = useState<string | undefined>(undefined);
  const [pendingCoverBlob, setPendingCoverBlob] = useState<Blob | null | undefined>(undefined);
  const [coverChanged, setCoverChanged] = useState(false);
  const [coverCleared, setCoverCleared] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open || !track) return;
    setTitle(track.title || '');
    setArtist(track.artist || '');
    setAlbum(track.album || '');
    setCoverUrlInput(
      track.coverUrl && /^https?:/i.test(track.coverUrl) ? track.coverUrl : ''
    );
    setPendingCoverPreview(undefined);
    setPendingCoverBlob(undefined);
    setCoverChanged(false);
    setCoverCleared(false);
    setError('');
    setSaving(false);
  }, [open, track?.id]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open || !track) return null;

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    setError('');
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Vui lòng chọn tệp ảnh (JPG, PNG, WEBP).');
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      setError('Ảnh cover tối đa 12 MB.');
      return;
    }
    try {
      const { blob, dataUrl } = await compressCoverFile(file);
      setPendingCoverBlob(blob);
      setPendingCoverPreview(dataUrl);
      setCoverChanged(true);
      setCoverCleared(false);
      setCoverUrlInput('');
    } catch {
      setError('Không thể đọc tệp ảnh này.');
    }
  };

  const handleApplyUrl = () => {
    setError('');
    const trimmed = coverUrlInput.trim();
    if (!trimmed) {
      setError('Vui lòng nhập liên kết ảnh hoặc chọn ảnh từ máy.');
      return;
    }
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        setError('Liên kết ảnh phải bắt đầu bằng http:// hoặc https://');
        return;
      }
      setPendingCoverBlob(undefined);
      setPendingCoverPreview(parsed.toString());
      setCoverChanged(true);
      setCoverCleared(false);
    } catch {
      setError('Liên kết ảnh không hợp lệ.');
    }
  };

  const handleClearCover = () => {
    setError('');
    setPendingCoverBlob(null);
    setPendingCoverPreview(undefined);
    setCoverUrlInput('');
    setCoverChanged(true);
    setCoverCleared(true);
  };

  const handleResetPendingCover = () => {
    setError('');
    setPendingCoverBlob(undefined);
    setPendingCoverPreview(undefined);
    setCoverUrlInput(
      track.coverUrl && /^https?:/i.test(track.coverUrl) ? track.coverUrl : ''
    );
    setCoverChanged(false);
    setCoverCleared(false);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setError('Tên bài hát không được để trống.');
      return;
    }

    setSaving(true);
    try {
      await onSave(track, {
        title: trimmedTitle,
        artist: artist.trim() || 'Nghệ sĩ chưa xác định',
        album: album.trim(),
        coverChanged,
        coverUrl: coverCleared ? undefined : pendingCoverPreview,
        coverBlob: coverCleared ? null : pendingCoverBlob,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể lưu thông tin bài hát.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-900/35 backdrop-blur-[2px] overflow-y-auto"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={mode === 'tag' ? 'Edit tag bài hát' : 'Ảnh cover bài hát'}
        className="w-full max-w-md rounded-2xl tnhac-glass-3d-modal overflow-hidden flex flex-col max-h-[calc(100dvh-1rem)] sm:max-h-[90dvh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="shrink-0 flex items-center justify-between px-4 sm:px-5 py-3 sm:py-4 border-b border-white/50">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900 truncate">
              {mode === 'tag' ? 'Edit tag bài hát' : 'Ảnh cover bài hát'}
            </h2>
            <p className="text-xs text-slate-500 truncate mt-0.5">{track.fileName}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-white/50 transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="shrink-0 px-4 sm:px-5 pt-2.5 sm:pt-3">
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl tnhac-glass-3d-sub">
            <button
              type="button"
              onClick={() => onModeChange('tag')}
              className={`inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                mode === 'tag'
                  ? 'bg-white text-sky-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Tag className="w-3.5 h-3.5" />
              <span>Edit tag</span>
            </button>
            <button
              type="button"
              onClick={() => onModeChange('cover')}
              className={`inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                mode === 'cover'
                  ? 'bg-white text-sky-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ImagePlus className="w-3.5 h-3.5" />
              <span>Ảnh cover bài hát</span>
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-5 py-3.5 sm:py-4 space-y-3.5 sm:space-y-4">
          {mode === 'tag' ? (
            <div className="space-y-3">
              <div className="space-y-1">
                <label
                  htmlFor="track-edit-title"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Tên bài hát
                </label>
                <input
                  id="track-edit-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Nhập tên bài hát"
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 bg-white text-slate-900 focus:outline-none focus:border-sky-600"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="track-edit-artist"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Ca sĩ / Nghệ sĩ
                </label>
                <input
                  id="track-edit-artist"
                  type="text"
                  value={artist}
                  onChange={(e) => setArtist(e.target.value)}
                  placeholder="Nghệ sĩ chưa xác định"
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 bg-white text-slate-900 focus:outline-none focus:border-sky-600"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="track-edit-album"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Album
                </label>
                <input
                  id="track-edit-album"
                  type="text"
                  value={album}
                  onChange={(e) => setAlbum(e.target.value)}
                  placeholder="Tên album (tùy chọn)"
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 bg-white text-slate-900 focus:outline-none focus:border-sky-600"
                />
              </div>
            </div>
          ) : (
            <div className="space-y-3.5">
              <div className="flex flex-col items-center gap-2.5">
                <div className="w-24 h-24 sm:w-36 sm:h-36 rounded-2xl overflow-hidden border border-slate-200 bg-slate-50 shadow-xs">
                  {coverCleared ? (
                    <TrackCoverImage
                      track={null}
                      appearance={appearance}
                      alt={track.title}
                      className="w-full h-full object-cover"
                    />
                  ) : pendingCoverPreview ? (
                    <img
                      src={pendingCoverPreview}
                      alt={track.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <TrackCoverImage
                      track={track}
                      appearance={appearance}
                      alt={track.title}
                      className="w-full h-full object-cover"
                    />
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleClearCover}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 text-slate-600 hover:text-rose-700 hover:border-rose-200 hover:bg-rose-50/50 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Xóa cover</span>
                  </button>
                  {coverChanged && (
                    <button
                      type="button"
                      onClick={handleResetPendingCover}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-50 transition-colors"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Hoàn tác</span>
                    </button>
                  )}
                </div>
              </div>

              <label className="flex items-center justify-center gap-2 w-full px-4 py-2.5 rounded-xl border border-dashed border-slate-300 hover:border-sky-500 hover:bg-sky-50/30 cursor-pointer transition-colors text-xs font-semibold text-slate-700">
                <ImagePlus className="w-4 h-4 text-sky-600" />
                <span>Chọn ảnh cover từ máy (JPG, PNG, WEBP)</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleFileChange}
                  className="sr-only"
                />
              </label>

              <div className="flex gap-2">
                <input
                  type="url"
                  value={coverUrlInput}
                  onChange={(e) => setCoverUrlInput(e.target.value)}
                  placeholder="Hoặc dán liên kết ảnh https://..."
                  className="flex-1 min-w-0 px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white text-slate-900 focus:outline-none focus:border-sky-600"
                />
                <button
                  type="button"
                  onClick={handleApplyUrl}
                  className="px-3.5 py-2 text-xs font-semibold rounded-xl border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0"
                >
                  Dùng link
                </button>
              </div>
            </div>
          )}

          {error && <p className="text-xs font-medium text-red-600">{error}</p>}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 transition-colors"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-semibold rounded-xl bg-sky-600 text-white hover:bg-sky-700 disabled:opacity-50 transition-colors"
            >
              {saving ? 'Đang lưu...' : 'Lưu thay đổi'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
