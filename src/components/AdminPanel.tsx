import {
  CheckCircle2,
  Cloud,
  CloudUpload,
  FileText,
  KeyRound,
  LogOut,
  Pencil,
  RefreshCw,
  Server,
  Trash2,
  Upload,
} from 'lucide-react';
import { memo, useState, type ChangeEvent, type FormEvent } from 'react';
import type { B2ConfigStatus, Track } from '../types/music';
import {
  getServerBaseUrl,
  parseServerUrlFromTxtContent,
  readJsonResponse,
  resolveApiUrl,
  setServerBaseUrl,
} from '../utils/api';
import { formatFileSize, formatTime } from '../utils/format';
import { TrackCoverImage } from './TrackCoverImage';

interface AdminPanelProps {
  adminToken: string | null;
  adminUsername: string | null;
  tracks: Track[];
  b2Status: B2ConfigStatus;
  surfaceStyle: React.CSSProperties;
  onLoginSuccess: (token: string, username: string) => void;
  onLogout: () => void;
  onTracksUpdated: (tracks: Track[], b2Status?: B2ConfigStatus) => void;
  onSelectTrackToPlay: (track: Track) => void;
  onServerUrlUpdated?: () => void;
}

export const AdminPanel = memo(function AdminPanel({
  adminToken,
  adminUsername,
  tracks,
  b2Status,
  surfaceStyle,
  onLoginSuccess,
  onLogout,
  onTracksUpdated,
  onSelectTrackToPlay,
  onServerUrlUpdated,
}: AdminPanelProps) {
  // Login state
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState('');

  // Server URL state
  const [serverUrlInput, setServerUrlInput] = useState(() => getServerBaseUrl());
  const [serverUrlNotice, setServerUrlNotice] = useState('');

  // Feedback banner
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Backblaze B2 Config form
  const [showB2Config, setShowB2Config] = useState(!b2Status.configured);
  const [keyId, setKeyId] = useState('');
  const [applicationKey, setApplicationKey] = useState('');
  const [bucketName, setBucketName] = useState(b2Status.bucketName || '');
  const [bucketId, setBucketId] = useState(b2Status.bucketId || '');
  const [b2Saving, setB2Saving] = useState(false);
  const [b2Testing, setB2Testing] = useState(false);
  const [b2Syncing, setB2Syncing] = useState(false);

  // Upload track form
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadArtist, setUploadArtist] = useState('');
  const [uploadAlbum, setUploadAlbum] = useState('');
  const [uploadCoverUrl, setUploadCoverUrl] = useState('');
  const [uploadLyrics, setUploadLyrics] = useState('');
  const [uploading, setUploading] = useState(false);

  // Edit track modal state
  const [editingTrack, setEditingTrack] = useState<Track | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editArtist, setEditArtist] = useState('');
  const [editAlbum, setEditAlbum] = useState('');
  const [editFileName, setEditFileName] = useState('');
  const [editCoverUrl, setEditCoverUrl] = useState('');
  const [editLyrics, setEditLyrics] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [detectingCover, setDetectingCover] = useState(false);

  // Busy row ids (delete / push-b2)
  const [busyTrackId, setBusyTrackId] = useState<string | null>(null);

  // Password change state
  const [showPassForm, setShowPassForm] = useState(false);
  const [newAdminPassword, setNewAdminPassword] = useState('');
  const [changingPass, setChangingPass] = useState(false);

  const authHeaders = () => ({
    Authorization: `Bearer ${adminToken}`,
  });

  const handleSaveServerUrl = (rawUrl: string, sourceLabel?: string) => {
    setServerUrlNotice('');
    if (!rawUrl.trim()) {
      setServerBaseUrl('');
      setServerUrlInput('');
      setServerUrlNotice('Đã chuyển về máy chủ mặc định hiện tại.');
      onServerUrlUpdated?.();
      return;
    }
    const saved = setServerBaseUrl(rawUrl);
    if (!saved) {
      setServerUrlNotice('Địa chỉ máy chủ không hợp lệ (cần bắt đầu bằng http:// hoặc https://).');
      return;
    }
    setServerUrlInput(saved);
    setServerUrlNotice(
      sourceLabel
        ? `Đã tự động cập nhật từ ${sourceLabel}: ${saved}`
        : `Đã lưu địa chỉ máy chủ: ${saved}`
    );
    onServerUrlUpdated?.();
  };

  const handleServerTxtUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const content = await file.text();
      const extracted = parseServerUrlFromTxtContent(content);
      if (!extracted) {
        setServerUrlNotice(`Không tìm thấy liên kết http:// hoặc https:// trong tệp ${file.name}.`);
        return;
      }
      handleSaveServerUrl(extracted, file.name);
    } catch {
      setServerUrlNotice(`Không thể đọc tệp ${file.name}.`);
    }
  };

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setLoginError('');
    setLoginLoading(true);
    try {
      const res = await fetch(resolveApiUrl('/api/admin/login'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      const data = await readJsonResponse<{ token?: string; username?: string; error?: string }>(res);
      if (!res.ok || !data.token) {
        setLoginError(data.error || 'Đăng nhập thất bại.');
        return;
      }
      setPassword('');
      onLoginSuccess(data.token, data.username || username);
    } catch {
      setLoginError('Không thể kết nối máy chủ.');
    } finally {
      setLoginLoading(false);
    }
  };

  const handleSaveB2Config = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setB2Saving(true);
    try {
      const res = await fetch(resolveApiUrl('/api/admin/b2-config'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders(),
        },
        body: JSON.stringify({ keyId, applicationKey, bucketName, bucketId }),
      });
      const data = await readJsonResponse<{ b2Status?: B2ConfigStatus; message?: string; error?: string }>(res);
      if (!res.ok) {
        setFeedback({ type: 'error', text: data.error || 'Lưu cấu hình B2 thất bại.' });
        return;
      }
      setKeyId('');
      setApplicationKey('');
      onTracksUpdated(tracks, data.b2Status);
      setFeedback({ type: 'success', text: data.message || 'Đã lưu cấu hình Backblaze B2.' });
      setShowB2Config(false);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Lỗi kết nối khi lưu cấu hình Backblaze B2.',
      });
    } finally {
      setB2Saving(false);
    }
  };

  const handleTestB2 = async () => {
    setFeedback(null);
    setB2Testing(true);
    try {
      const res = await fetch(resolveApiUrl('/api/admin/b2-test'), {
        method: 'POST',
        headers: authHeaders(),
      });
      const data = await readJsonResponse<{ message?: string; error?: string }>(res);
      if (!res.ok) {
        setFeedback({ type: 'error', text: data.error || 'Kiểm tra kết nối thất bại.' });
        return;
      }
      setFeedback({ type: 'success', text: data.message || 'Kết nối Backblaze B2 ổn định.' });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Lỗi mạng khi kiểm tra kết nối Backblaze B2.',
      });
    } finally {
      setB2Testing(false);
    }
  };

  const handleSyncB2 = async () => {
    setFeedback(null);
    setB2Syncing(true);
    try {
      const res = await fetch(resolveApiUrl('/api/admin/b2-sync'), {
        method: 'POST',
        headers: authHeaders(),
      });
      const data = await readJsonResponse<{
        tracks?: Track[];
        b2Status?: B2ConfigStatus;
        message?: string;
        error?: string;
      }>(res);
      if (!res.ok || !data.tracks) {
        setFeedback({ type: 'error', text: data.error || 'Đồng bộ Backblaze B2 thất bại.' });
        return;
      }
      onTracksUpdated(data.tracks, data.b2Status);
      setFeedback({ type: 'success', text: data.message || 'Đã đồng bộ Backblaze B2.' });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Lỗi mạng khi đồng bộ Backblaze B2.',
      });
    } finally {
      setB2Syncing(false);
    }
  };

  const handleFileSelect = (file: File | null) => {
    setUploadFile(file);
    if (!file) return;
    const base = file.name.replace(/\.[^.]+$/, '');
    const parts = base.split(' - ');
    if (parts.length >= 2) {
      setUploadArtist(parts[0].trim());
      setUploadTitle(parts.slice(1).join(' - ').trim());
    } else {
      setUploadTitle(base.trim());
    }
  };

  const handleUploadTrack = async (e: FormEvent) => {
    e.preventDefault();
    if (!uploadFile) {
      setFeedback({ type: 'error', text: 'Vui lòng chọn tệp nhạc trước khi tải lên.' });
      return;
    }

    setFeedback(null);
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('audio', uploadFile);
      formData.append('title', uploadTitle);
      formData.append('artist', uploadArtist);
      formData.append('album', uploadAlbum);
      if (uploadCoverUrl.trim()) formData.append('coverUrl', uploadCoverUrl.trim());
      if (uploadLyrics.trim()) formData.append('lyrics', uploadLyrics.trim());

      const res = await fetch(resolveApiUrl('/api/tracks'), {
        method: 'POST',
        headers: authHeaders(),
        body: formData,
      });
      const data = await readJsonResponse<{ tracks?: Track[]; message?: string; error?: string }>(res);
      if (!res.ok || !data.tracks) {
        setFeedback({ type: 'error', text: data.error || 'Tải nhạc lên thất bại.' });
        return;
      }
      onTracksUpdated(data.tracks);
      setUploadFile(null);
      setUploadTitle('');
      setUploadArtist('');
      setUploadAlbum('');
      setUploadCoverUrl('');
      setUploadLyrics('');
      setFeedback({ type: 'success', text: data.message || 'Đã tải nhạc lên thành công.' });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Lỗi mạng khi tải nhạc lên.',
      });
    } finally {
      setUploading(false);
    }
  };

  const openEditModal = (track: Track) => {
    setEditingTrack(track);
    setEditTitle(track.title);
    setEditArtist(track.artist);
    setEditAlbum(track.album);
    setEditFileName(track.fileName);
    setEditCoverUrl(track.coverUrl || '');
    setEditLyrics(track.lyrics || '');
  };

  const handleSaveEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingTrack) return;
    setSavingEdit(true);
    setFeedback(null);
    try {
      const res = await fetch(resolveApiUrl(`/api/tracks/${encodeURIComponent(editingTrack.id)}`), {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders(),
        },
        body: JSON.stringify({
          title: editTitle,
          artist: editArtist,
          album: editAlbum,
          fileName: editFileName,
          coverUrl: editCoverUrl,
          lyrics: editLyrics,
        }),
      });
      const data = await readJsonResponse<{ tracks?: Track[]; message?: string; error?: string }>(res);
      if (!res.ok || !data.tracks) {
        setFeedback({ type: 'error', text: data.error || 'Cập nhật bài hát thất bại.' });
        return;
      }
      onTracksUpdated(data.tracks);
      setEditingTrack(null);
      setFeedback({ type: 'success', text: data.message || 'Đã cập nhật bài hát.' });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Lỗi mạng khi cập nhật bài hát.',
      });
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDetectCover = async () => {
    if (!editingTrack) return;
    setDetectingCover(true);
    setFeedback(null);
    try {
      const res = await fetch(resolveApiUrl(`/api/tracks/${encodeURIComponent(editingTrack.id)}/detect-cover`), {
        method: 'POST',
        headers: authHeaders(),
      });
      const data = await readJsonResponse<{
        coverUrl?: string;
        tracks?: Track[];
        message?: string;
        error?: string;
      }>(res);
      if (!res.ok || !data.tracks) {
        setFeedback({ type: 'error', text: data.error || 'Tự nhận cover thất bại.' });
        return;
      }
      setEditCoverUrl(data.coverUrl || '');
      onTracksUpdated(data.tracks);
      setFeedback({ type: 'success', text: data.message || 'Đã nhận diện ảnh bìa.' });
    } catch {
      setFeedback({ type: 'error', text: 'Lỗi mạng khi tự nhận cover.' });
    } finally {
      setDetectingCover(false);
    }
  };

  const handleDeleteTrack = async (track: Track) => {
    setBusyTrackId(track.id);
    setFeedback(null);
    try {
      const res = await fetch(resolveApiUrl(`/api/tracks/${encodeURIComponent(track.id)}`), {
        method: 'DELETE',
        headers: authHeaders(),
      });
      const data = await readJsonResponse<{ tracks?: Track[]; message?: string; error?: string }>(res);
      if (!res.ok || !data.tracks) {
        setFeedback({ type: 'error', text: data.error || 'Xóa bài hát thất bại.' });
        return;
      }
      onTracksUpdated(data.tracks);
      setFeedback({ type: 'success', text: data.message || 'Đã xóa bài hát.' });
    } catch {
      setFeedback({ type: 'error', text: 'Lỗi mạng khi xóa bài hát.' });
    } finally {
      setBusyTrackId(null);
    }
  };

  const handlePushToB2 = async (track: Track) => {
    setBusyTrackId(track.id);
    setFeedback(null);
    try {
      const res = await fetch(resolveApiUrl(`/api/tracks/${encodeURIComponent(track.id)}/push-b2`), {
        method: 'POST',
        headers: authHeaders(),
      });
      const data = await readJsonResponse<{ tracks?: Track[]; message?: string; error?: string }>(res);
      if (!res.ok || !data.tracks) {
        setFeedback({ type: 'error', text: data.error || 'Đẩy bài hát lên Backblaze B2 thất bại.' });
        return;
      }
      onTracksUpdated(data.tracks);
      setFeedback({ type: 'success', text: data.message || 'Đã đẩy lên Backblaze B2.' });
    } catch {
      setFeedback({ type: 'error', text: 'Lỗi mạng khi đẩy tệp lên Backblaze B2.' });
    } finally {
      setBusyTrackId(null);
    }
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    setChangingPass(true);
    setFeedback(null);
    try {
      const res = await fetch(resolveApiUrl('/api/admin/change-password'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders(),
        },
        body: JSON.stringify({ newPassword: newAdminPassword }),
      });
      const data = await readJsonResponse<{ message?: string; error?: string }>(res);
      if (!res.ok) {
        setFeedback({ type: 'error', text: data.error || 'Đổi mật khẩu thất bại.' });
        return;
      }
      setNewAdminPassword('');
      setShowPassForm(false);
      setFeedback({ type: 'success', text: data.message || 'Đã cập nhật mật khẩu.' });
    } catch {
      setFeedback({ type: 'error', text: 'Lỗi mạng khi đổi mật khẩu.' });
    } finally {
      setChangingPass(false);
    }
  };

  if (!adminToken) {
    return (
      <div className="max-w-md mx-auto py-8 space-y-5">
        <div
          style={surfaceStyle}
          className="rounded-2xl tnhac-glass-3d-panel p-7 space-y-6"
        >
          <div className="space-y-1.5">
            <h2 className="text-xl font-bold text-slate-900">Đăng nhập quản trị nhạc</h2>
            <p className="text-sm text-slate-500">
              Quản lý tải lên, chỉnh sửa, xóa bài hát và đồng bộ đám mây Backblaze.com.
            </p>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Tên đăng nhập
              </label>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 bg-white/90 text-slate-900 focus:outline-none focus:border-sky-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Mật khẩu quản trị
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Nhập mật khẩu trong tệp admin.txt"
                required
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 bg-white/90 text-slate-900 focus:outline-none focus:border-sky-600"
              />
            </div>

            {loginError && (
              <p className="text-xs font-medium text-red-600">{loginError}</p>
            )}

            <button
              type="submit"
              disabled={loginLoading}
              className="w-full py-2.5 px-4 text-sm font-semibold rounded-xl bg-sky-600 text-white hover:bg-sky-700 disabled:opacity-60 transition-colors"
            >
              {loginLoading ? 'Đang xác thực...' : 'Đăng nhập quản trị'}
            </button>
          </form>
        </div>

        {/* Optional Server URL & auto-update from .txt */}
        <div
          style={surfaceStyle}
          className="rounded-2xl tnhac-glass-3d-panel p-5 space-y-3"
        >
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
            <Server className="w-3.5 h-3.5 text-sky-600" />
            <span>Địa chỉ máy chủ (Tùy chọn cho APK / Máy chủ riêng)</span>
          </div>
          <div className="flex gap-2">
            <input
              type="url"
              value={serverUrlInput}
              onChange={(e) => setServerUrlInput(e.target.value)}
              placeholder="Để trống để dùng máy chủ hiện tại"
              className="flex-1 px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white text-slate-900 focus:outline-none focus:border-sky-600"
            />
            <button
              type="button"
              onClick={() => handleSaveServerUrl(serverUrlInput)}
              className="px-3 py-2 text-xs font-semibold rounded-xl bg-slate-900 text-white hover:bg-slate-800 shrink-0"
            >
              Lưu
            </button>
          </div>
          <div className="flex items-center justify-between gap-2">
            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer">
              <FileText className="w-3.5 h-3.5 text-sky-600" />
              <span>Cập nhật tự động từ file.txt</span>
              <input
                type="file"
                accept=".txt,text/plain"
                onChange={handleServerTxtUpload}
                className="sr-only"
              />
            </label>
            {serverUrlInput && (
              <button
                type="button"
                onClick={() => handleSaveServerUrl('')}
                className="text-xs text-slate-500 hover:text-slate-900"
              >
                Xóa URL
              </button>
            )}
          </div>
          {serverUrlNotice && <p className="text-xs text-sky-700">{serverUrlNotice}</p>}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Admin Top Header Strip */}
      <div
        style={surfaceStyle}
        className="rounded-2xl tnhac-glass-3d-panel px-6 py-4 flex flex-wrap items-center justify-between gap-4"
      >
        <div className="space-y-0.5">
          <h2 className="text-lg font-bold text-slate-900">
            Quản trị kho nhạc & Backblaze B2
          </h2>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span>Tài khoản: {adminUsername || 'admin'}</span>
            <span aria-hidden="true">·</span>
            <span>
              Backblaze B2:{' '}
              {b2Status.configured
                ? `Đã kết nối (${b2Status.bucketName || 'Bucket mặc định'})`
                : 'Chưa cấu hình khóa API'}
            </span>
            {b2Status.lastSyncedAt && (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  Đồng bộ gần nhất:{' '}
                  {new Date(b2Status.lastSyncedAt).toLocaleString('vi-VN')}
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowB2Config((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 transition-colors whitespace-nowrap shrink-0"
          >
            <Cloud className="w-3.5 h-3.5 text-sky-600" />
            <span>{showB2Config ? 'Ẩn cấu hình B2' : 'Cấu hình Backblaze'}</span>
          </button>

          <button
            type="button"
            onClick={handleSyncB2}
            disabled={b2Syncing || !b2Status.configured}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-xl bg-sky-600 text-white hover:bg-sky-700 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${b2Syncing ? 'animate-spin' : ''}`} />
            <span>{b2Syncing ? 'Đang đồng bộ...' : 'Đồng bộ Backblaze.com'}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowPassForm((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 transition-colors whitespace-nowrap shrink-0"
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>Đổi mật khẩu</span>
          </button>

          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-xl border border-slate-200 bg-white hover:bg-red-50 hover:text-red-700 text-slate-600 transition-colors whitespace-nowrap shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Đăng xuất</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm flex items-center gap-2 ${
            feedback.type === 'success'
              ? 'border-emerald-200 bg-emerald-50/90 text-emerald-800'
              : 'border-red-200 bg-red-50/90 text-red-800'
          }`}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Optional Change Password Form */}
      {showPassForm && (
        <form
          onSubmit={handleChangePassword}
          style={surfaceStyle}
          className="rounded-2xl tnhac-glass-3d-panel p-5 flex flex-wrap items-end gap-3"
        >
          <div className="flex-1 min-w-[220px]">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Mật khẩu quản trị mới (lưu vào data/admin.txt)
            </label>
            <input
              type="password"
              value={newAdminPassword}
              onChange={(e) => setNewAdminPassword(e.target.value)}
              placeholder="Ít nhất 6 ký tự"
              minLength={6}
              required
              className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 bg-white text-slate-900 focus:outline-none focus:border-sky-600"
            />
          </div>
          <button
            type="submit"
            disabled={changingPass}
            className="px-4 py-2 text-xs font-semibold rounded-xl bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {changingPass ? 'Đang lưu...' : 'Cập nhật mật khẩu'}
          </button>
        </form>
      )}

      {/* Backblaze B2 Connection Settings */}
      {showB2Config && (
        <form
          onSubmit={handleSaveB2Config}
          style={surfaceStyle}
          className="rounded-2xl tnhac-glass-3d-panel p-6 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Kết nối Backblaze B2 Cloud Storage
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Tạo App Key trên Backblaze.com (App Keys → Add a New Application Key với quyền Read & Write).
              </p>
            </div>
            {b2Status.configured && (
              <button
                type="button"
                onClick={handleTestB2}
                disabled={b2Testing}
                className="px-3.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700"
              >
                {b2Testing ? 'Đang kiểm tra...' : 'Kiểm tra kết nối hiện tại'}
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Key ID (keyID)
              </label>
              <input
                type="text"
                value={keyId}
                onChange={(e) => setKeyId(e.target.value)}
                placeholder={b2Status.configured ? b2Status.keyIdMasked : 'Ví dụ: 004a1b2c3d4e5f0000000001'}
                className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-slate-200 bg-white text-slate-900 focus:outline-none focus:border-sky-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Application Key
              </label>
              <input
                type="password"
                value={applicationKey}
                onChange={(e) => setApplicationKey(e.target.value)}
                placeholder={
                  b2Status.hasApplicationKey
                    ? `${b2Status.appKeyMasked || '••••••••'} (đã nhúng sẵn trên máy chủ)`
                    : 'K004...'
                }
                className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-slate-200 bg-white text-slate-900 focus:outline-none focus:border-sky-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Tên Bucket (Bucket Name)
              </label>
              <input
                type="text"
                value={bucketName}
                onChange={(e) => setBucketName(e.target.value)}
                placeholder="Ví dụ: my-personal-music"
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 bg-white text-slate-900 focus:outline-none focus:border-sky-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Bucket ID (tùy chọn — tự nhận diện nếu để trống)
              </label>
              <input
                type="text"
                value={bucketId}
                onChange={(e) => setBucketId(e.target.value)}
                placeholder="Tự động tra cứu theo Bucket Name"
                className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-slate-200 bg-white text-slate-900 focus:outline-none focus:border-sky-600"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="submit"
              disabled={b2Saving}
              className="px-4 py-2 text-xs font-semibold rounded-xl bg-sky-600 text-white hover:bg-sky-700 disabled:opacity-50 transition-colors"
            >
              {b2Saving ? 'Đang xác thực & lưu...' : 'Lưu cấu hình Backblaze B2'}
            </button>
          </div>
        </form>
      )}

      {/* Upload & Library Management Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Upload Form */}
        <form
          onSubmit={handleUploadTrack}
          style={surfaceStyle}
          className="lg:col-span-4 rounded-2xl tnhac-glass-3d-panel p-6 space-y-4"
        >
          <div>
            <h3 className="text-base font-semibold text-slate-900">Tải nhạc lên</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {b2Status.configured
                ? `Tệp sẽ được tải thẳng lên Backblaze B2 (${b2Status.bucketName}).`
                : 'Chưa kết nối Backblaze B2: tệp sẽ lưu nội bộ và có thể đẩy lên B2 sau.'}
            </p>
          </div>

          <label className="flex flex-col items-center justify-center gap-1.5 px-4 py-5 rounded-xl border border-dashed border-slate-300 hover:border-sky-500 hover:bg-sky-50/30 cursor-pointer transition-colors text-center">
            <Upload className="w-5 h-5 text-sky-600" />
            <span className="text-xs font-medium text-slate-700">
              {uploadFile ? uploadFile.name : 'Chọn tệp MP3, FLAC, WAV, OGG, M4A'}
            </span>
            {uploadFile && (
              <span className="text-[11px] font-mono text-slate-400">
                {formatFileSize(uploadFile.size)}
              </span>
            )}
            <input
              type="file"
              accept=".mp3,.flac,.wav,.ogg,.m4a,.aac,.webm,.opus,audio/*"
              onChange={(e) => handleFileSelect(e.target.files?.[0] || null)}
              className="sr-only"
            />
          </label>

          <div className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Tên bài hát</label>
              <input
                type="text"
                value={uploadTitle}
                onChange={(e) => setUploadTitle(e.target.value)}
                placeholder="Tự động điền từ tên tệp"
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 bg-white text-slate-900 focus:outline-none focus:border-sky-600"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Ca sĩ</label>
                <input
                  type="text"
                  value={uploadArtist}
                  onChange={(e) => setUploadArtist(e.target.value)}
                  placeholder="Nghệ sĩ"
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 bg-white text-slate-900 focus:outline-none focus:border-sky-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Album</label>
                <input
                  type="text"
                  value={uploadAlbum}
                  onChange={(e) => setUploadAlbum(e.target.value)}
                  placeholder="Tên album"
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 bg-white text-slate-900 focus:outline-none focus:border-sky-600"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Ảnh bìa URL (để trống để tự nhận cover)
              </label>
              <input
                type="url"
                value={uploadCoverUrl}
                onChange={(e) => setUploadCoverUrl(e.target.value)}
                placeholder="Tự động lấy từ tệp nhạc hoặc tìm cover"
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 bg-white text-slate-900 focus:outline-none focus:border-sky-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Lời bài hát / LRC (tùy chọn)
              </label>
              <textarea
                rows={3}
                value={uploadLyrics}
                onChange={(e) => setUploadLyrics(e.target.value)}
                placeholder="[00:12.00] Dòng lời đầu tiên..."
                className="w-full px-3 py-2 text-xs font-mono rounded-xl border border-slate-200 bg-white text-slate-900 focus:outline-none focus:border-sky-600"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={uploading || !uploadFile}
            className="w-full py-2.5 px-4 text-sm font-semibold rounded-xl bg-sky-600 text-white hover:bg-sky-700 disabled:opacity-50 transition-colors"
          >
            {uploading
              ? 'Đang tải lên...'
              : b2Status.configured
                ? 'Tải lên & Đồng bộ Backblaze'
                : 'Tải lên kho nhạc'}
          </button>
        </form>

        {/* Track Management Table */}
        <div
          style={surfaceStyle}
          className="lg:col-span-8 rounded-2xl tnhac-glass-3d-panel overflow-hidden"
        >
          <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
            <h3 className="text-base font-semibold text-slate-900">
              Danh sách bài hát ({tracks.length})
            </h3>
            <span className="text-xs text-slate-500">
              Sửa thông tin, đổi tên tệp hoặc xóa trực tiếp trên Backblaze.com
            </span>
          </div>

          {tracks.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              Chưa có bài hát nào. Hãy tải bài hát đầu tiên ở khung bên trái hoặc nhấn Đồng bộ Backblaze.com.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {tracks.map((track) => {
                const isBusy = busyTrackId === track.id;
                return (
                  <div
                    key={track.id}
                    className="px-6 py-3.5 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => onSelectTrackToPlay(track)}
                      className="tnhac-row-press rounded-xl p-1 -m-1 min-w-0 flex-1 flex items-center gap-3 text-left"
                    >
                      <TrackCoverImage
                        track={track}
                        alt={track.title}
                        variant="list"
                        className="w-10 h-10 rounded-lg object-cover border border-slate-200 shrink-0 bg-slate-50"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-slate-900 truncate hover:text-sky-700 transition-colors">
                          {track.title}
                        </p>
                        <p className="text-xs text-slate-500 truncate mt-0.5">
                          {track.artist}
                          <span aria-hidden="true"> · </span>
                          {track.album}
                          <span aria-hidden="true"> · </span>
                          {track.source === 'b2' ? 'Backblaze B2' : 'Nội bộ'}
                          <span aria-hidden="true"> · </span>
                          <span className="font-mono">
                            {track.format} · {formatFileSize(track.fileSize)}
                            {track.duration > 0 ? ` · ${formatTime(track.duration)}` : ''}
                          </span>
                        </p>
                      </div>
                    </button>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {track.source === 'local' && b2Status.configured && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handlePushToB2(track)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-sky-200 bg-sky-50 text-sky-700 hover:bg-sky-100 disabled:opacity-50 transition-colors"
                          title="Đẩy tệp này lên Backblaze B2"
                        >
                          <CloudUpload className="w-3.5 h-3.5" />
                          <span>Đẩy B2</span>
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => openEditModal(track)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-50 transition-colors"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>Sửa</span>
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleDeleteTrack(track)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 bg-white text-red-600 hover:bg-red-50 hover:border-red-200 disabled:opacity-50 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>{isBusy ? 'Đang xóa...' : 'Xóa'}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Edit Track Modal */}
      {editingTrack && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-900/25 backdrop-blur-[2px] overflow-y-auto"
          onClick={() => setEditingTrack(null)}
        >
          <form
            onSubmit={handleSaveEdit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg max-h-[calc(100dvh-1rem)] sm:max-h-[90dvh] overflow-y-auto rounded-2xl tnhac-glass-3d-modal p-4 sm:p-6 space-y-4"
          >
            <div>
              <h3 className="text-base font-bold text-slate-900">Chỉnh sửa thông tin bài hát</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {editingTrack.source === 'b2'
                  ? 'Thay đổi sẽ được cập nhật và đồng bộ trực tiếp lên Backblaze.com.'
                  : 'Cập nhật thông tin bài hát trong thư viện.'}
              </p>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Tên bài hát</label>
                <input
                  type="text"
                  required
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 focus:outline-none focus:border-sky-600"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Ca sĩ</label>
                  <input
                    type="text"
                    required
                    value={editArtist}
                    onChange={(e) => setEditArtist(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 focus:outline-none focus:border-sky-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Album</label>
                  <input
                    type="text"
                    value={editAlbum}
                    onChange={(e) => setEditAlbum(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 focus:outline-none focus:border-sky-600"
                  />
                </div>
              </div>

              {editingTrack.source === 'b2' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Tên tệp trên Backblaze B2
                  </label>
                  <input
                    type="text"
                    value={editFileName}
                    onChange={(e) => setEditFileName(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono rounded-xl border border-slate-200 focus:outline-none focus:border-sky-600"
                  />
                </div>
              )}

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-medium text-slate-700">
                    Ảnh bìa URL (tùy chọn)
                  </label>
                  <button
                    type="button"
                    onClick={handleDetectCover}
                    disabled={detectingCover}
                    className="text-xs font-semibold text-sky-700 hover:underline disabled:opacity-50"
                  >
                    {detectingCover ? 'Đang nhận cover...' : 'Tự nhận cover'}
                  </button>
                </div>
                <input
                  type="text"
                  value={editCoverUrl}
                  onChange={(e) => setEditCoverUrl(e.target.value)}
                  placeholder="https://... hoặc /api/tracks/.../cover"
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 focus:outline-none focus:border-sky-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Lời bài hát / LRC
                </label>
                <textarea
                  rows={4}
                  value={editLyrics}
                  onChange={(e) => setEditLyrics(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono rounded-xl border border-slate-200 focus:outline-none focus:border-sky-600"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingTrack(null)}
                className="px-4 py-2 text-xs font-medium rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="px-4 py-2 text-xs font-semibold rounded-xl bg-sky-600 text-white hover:bg-sky-700 disabled:opacity-50"
              >
                {savingEdit ? 'Đang lưu...' : 'Lưu thay đổi'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
});
