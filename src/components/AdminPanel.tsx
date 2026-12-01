import {
  AlertCircle,
  CheckCircle2,
  Cloud,
  CloudUpload,
  Eye,
  EyeOff,
  FileAudio,
  FileText,
  KeyRound,
  Loader2,
  LogOut,
  Pencil,
  RefreshCw,
  Server,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState, type ChangeEvent, type DragEvent, type FormEvent } from 'react';
import type { B2ConfigStatus, Track } from '../types/music';
import {
  diagnoseServerUrlHint,
  getServerBaseUrl,
  isCapacitorNative,
  normalizeServerUrl,
  readJsonResponse,
  resolveApiUrl,
  setServerBaseUrl,
} from '../utils/api';
import {
  authorizeDirectB2,
  DIRECT_B2_ADMIN_TOKEN,
  directB2DeleteTrack,
  directB2DetectCover,
  directB2SyncCatalog,
  directB2UpdateTrack,
  directB2UploadTrack,
  isDirectB2Configured,
  loadDirectB2Credentials,
  saveDirectB2Credentials,
} from '../utils/directB2';
import { formatFileSize, formatTime } from '../utils/format';

interface UploadQueueItem {
  id: string;
  file: File;
  status: 'pending' | 'uploading' | 'done' | 'error';
  error?: string;
}

const AUDIO_EXT_REGEX = /\.(mp3|flac|wav|ogg|m4a|aac|webm|opus)$/i;

function parseFilenameMeta(fileName: string): { title: string; artist: string } {
  const base = fileName.replace(/\.[^.]+$/, '');
  const parts = base.split(' - ');
  if (parts.length >= 2) {
    return {
      artist: parts[0].trim(),
      title: parts.slice(1).join(' - ').trim(),
    };
  }
  return {
    artist: '',
    title: base.trim(),
  };
}

function parseB2ConfigFromTxtContent(rawText: string): {
  keyId: string;
  applicationKey: string;
  bucketName: string;
  bucketId: string;
} {
  let keyId = '';
  let applicationKey = '';
  let bucketName = '';
  let bucketId = '';

  const lines = rawText.split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    const trimmed = lines[i].trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    const sepIdx = trimmed.includes('=')
      ? trimmed.indexOf('=')
      : trimmed.includes(':')
        ? trimmed.indexOf(':')
        : -1;
    if (sepIdx <= 0) continue;

    const key = trimmed.slice(0, sepIdx).trim().toLowerCase();
    let val = trimmed.slice(sepIdx + 1).trim();
    if (!val && trimmed.endsWith(':') && i + 1 < lines.length) {
      const nextLine = lines[i + 1].trim();
      if (nextLine && !nextLine.startsWith('#') && !nextLine.includes('=') && !nextLine.includes(':')) {
        val = nextLine;
        i += 1;
      }
    }

    if (key === 'b2_key_id' || key === 'keyid' || key === 'key_id') keyId = val;
    else if (
      key === 'b2_application_key' ||
      key === 'applicationkey' ||
      key === 'application_key'
    ) {
      applicationKey = val;
    } else if (key === 'b2_bucket_name' || key === 'bucketname' || key === 'bucket_name') {
      bucketName = val;
    } else if (key === 'b2_bucket_id' || key === 'bucketid' || key === 'bucket_id') {
      bucketId = val;
    }
  }

  return { keyId, applicationKey, bucketName, bucketId };
}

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
  onServerUrlChanged?: () => void;
}

export function AdminPanel({
  adminToken,
  adminUsername,
  tracks,
  b2Status,
  surfaceStyle,
  onLoginSuccess,
  onLogout,
  onTracksUpdated,
  onSelectTrackToPlay,
  onServerUrlChanged,
}: AdminPanelProps) {
  // Admin entry tabs ('login' | 'config') & Server URL / Direct B2 state
  const [adminEntryTab, setAdminEntryTab] = useState<'login' | 'config'>('login');
  const [serverUrlInput, setServerUrlInput] = useState(() => getServerBaseUrl());
  const [serverConfigTesting, setServerConfigTesting] = useState(false);
  const [serverConfigStatus, setServerConfigStatus] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('');
  const [directKeyId, setDirectKeyId] = useState(() => loadDirectB2Credentials()?.keyId || '');
  const [directAppKey, setDirectAppKey] = useState(
    () => loadDirectB2Credentials()?.applicationKey || ''
  );
  const [directBucketName, setDirectBucketName] = useState(
    () => loadDirectB2Credentials()?.bucketName || ''
  );
  const [directBucketId, setDirectBucketId] = useState(
    () => loadDirectB2Credentials()?.bucketId || ''
  );
  const [showDirectAppKey, setShowDirectAppKey] = useState(false);
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState('');

  const isDirectB2Session = adminToken === DIRECT_B2_ADMIN_TOKEN;

  // Feedback banner
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Backblaze B2 Config form
  const [showB2Config, setShowB2Config] = useState(!b2Status.configured);
  const [keyId, setKeyId] = useState('');
  const [applicationKey, setApplicationKey] = useState('');
  const [showB2AppKey, setShowB2AppKey] = useState(false);
  const [bucketName, setBucketName] = useState(b2Status.bucketName || '');
  const [bucketId, setBucketId] = useState(b2Status.bucketId || '');
  const [b2Saving, setB2Saving] = useState(false);
  const [b2Testing, setB2Testing] = useState(false);
  const [b2Syncing, setB2Syncing] = useState(false);
  const directTxtInputRef = useRef<HTMLInputElement | null>(null);
  const adminTxtInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (b2Status.configured) {
      setShowB2Config(false);
    }
    if (b2Status.bucketName) {
      setBucketName(b2Status.bucketName);
    }
    if (b2Status.bucketId) {
      setBucketId(b2Status.bucketId);
    }
  }, [b2Status.configured, b2Status.bucketName, b2Status.bucketId]);

  // Upload track queue & metadata form
  const [uploadQueue, setUploadQueue] = useState<UploadQueueItem[]>([]);
  const [isDragOver, setIsDragOver] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<{ current: number; total: number } | null>(
    null
  );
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

  const handleSaveServerUrlConfig = async () => {
    setServerConfigStatus(null);
    const trimmedInput = serverUrlInput.trim();
    if (!trimmedInput) {
      setServerBaseUrl('');
      onServerUrlChanged?.();
      setServerConfigStatus({
        type: 'success',
        text: 'Đã xóa URL tùy chỉnh (dùng máy chủ mặc định cùng nguồn).',
      });
      return;
    }

    const hint = diagnoseServerUrlHint(trimmedInput);
    if (hint) {
      setServerConfigStatus({ type: 'error', text: hint });
      return;
    }

    const normalized = normalizeServerUrl(trimmedInput);
    if (!normalized) {
      setServerConfigStatus({
        type: 'error',
        text: 'Địa chỉ máy chủ không hợp lệ (ví dụ: https://ten-mien.com).',
      });
      return;
    }

    setServerConfigTesting(true);
    try {
      const res = await fetch(`${normalized}/api/health`, { cache: 'no-store' });
      const data = await readJsonResponse<{ ok?: boolean }>(res);
      if (!res.ok || !data.ok) {
        setServerConfigStatus({
          type: 'error',
          text: 'Máy chủ phản hồi nhưng không đúng API của TNhac.',
        });
        return;
      }
      setServerBaseUrl(normalized);
      setServerUrlInput(normalized);
      onServerUrlChanged?.();
      setServerConfigStatus({
        type: 'success',
        text: `Đã kết nối & lưu máy chủ TNhac: ${normalized}`,
      });
    } catch (err) {
      setServerBaseUrl(normalized);
      setServerUrlInput(normalized);
      setServerConfigStatus({
        type: 'error',
        text:
          err instanceof Error && err.message && !/failed to fetch|networkerror/i.test(err.message)
            ? err.message
            : 'Không thể kết nối tới địa chỉ này. Đã lưu URL để thử lại khi có mạng.',
      });
    } finally {
      setServerConfigTesting(false);
    }
  };

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setLoginError('');

    const trimmedInput = serverUrlInput.trim();
    const hint = diagnoseServerUrlHint(trimmedInput);
    if (hint) {
      setAdminEntryTab('config');
      setServerConfigStatus({ type: 'error', text: hint });
      return;
    }

    if (trimmedInput) {
      const normalized = normalizeServerUrl(trimmedInput);
      if (!normalized) {
        setAdminEntryTab('config');
        setServerConfigStatus({
          type: 'error',
          text: 'Địa chỉ máy chủ không hợp lệ (ví dụ: https://ten-mien.com).',
        });
        return;
      }
      if (normalized !== getServerBaseUrl()) {
        setServerBaseUrl(normalized);
        setServerUrlInput(normalized);
        onServerUrlChanged?.();
      }
    } else if (getServerBaseUrl()) {
      setServerBaseUrl('');
      onServerUrlChanged?.();
    }

    if (isCapacitorNative() && !getServerBaseUrl()) {
      setLoginError(
        'Ứng dụng APK chưa có Địa chỉ máy chủ (Server URL). Hãy chuyển sang tab "Cấu hình Backblaze" để nhập URL máy chủ hoặc kết nối Trực tiếp Backblaze B2.'
      );
      return;
    }

    if (!/^\d{4}$/.test(password)) {
      setLoginError('Mật khẩu sai');
      return;
    }

    setLoginLoading(true);
    try {
      const res = await fetch(resolveApiUrl('/api/admin/login'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      const data = await readJsonResponse<{
        token?: string;
        username?: string;
        b2Status?: B2ConfigStatus;
        tracks?: Track[];
        b2Synced?: boolean;
        syncMessage?: string;
        syncError?: string;
        error?: string;
      }>(res);
      if (!res.ok || !data.token) {
        setLoginError(res.status === 401 ? 'Mật khẩu sai' : data.error || 'Mật khẩu sai');
        return;
      }
      setPassword('');
      if (data.tracks || data.b2Status) {
        onTracksUpdated(data.tracks || tracks, data.b2Status);
      }
      if (data.syncMessage) {
        setFeedback({ type: 'success', text: data.syncMessage });
      } else if (data.syncError) {
        setFeedback({ type: 'error', text: data.syncError });
      } else if (data.b2Status?.configured) {
        setFeedback({
          type: 'success',
          text: `Đã đăng nhập và nạp cấu hình Backblaze B2 (${data.b2Status.bucketName || 'sẵn sàng'}).`,
        });
      }
      onLoginSuccess(data.token, data.username || username.trim() || 'admin');
      if (!data.tracks) {
        onServerUrlChanged?.();
      }
    } catch (err) {
      const msg =
        err instanceof Error && err.message && !/failed to fetch|networkerror/i.test(err.message)
          ? err.message
          : 'Không thể kết nối máy chủ. Kiểm tra lại Server URL hoặc dùng Trực tiếp Backblaze B2 ở tab "Cấu hình Backblaze".';
      setLoginError(msg);
    } finally {
      setLoginLoading(false);
    }
  };

  const handleDirectB2Login = async (e: FormEvent) => {
    e.preventDefault();
    setLoginError('');

    const keyIdVal = directKeyId.replace(/\s+/g, '');
    const appKeyVal = directAppKey.replace(/\s+/g, '');
    if (!keyIdVal || !appKeyVal) {
      setLoginError('Vui lòng nhập đầy đủ Key ID và Application Key của Backblaze B2.');
      return;
    }

    setLoginLoading(true);
    try {
      setServerBaseUrl('');
      setServerUrlInput('');
      const creds = {
        keyId: keyIdVal,
        applicationKey: appKeyVal,
        bucketName: directBucketName.trim(),
        bucketId: directBucketId.replace(/\s+/g, ''),
      };
      const result = await directB2SyncCatalog(creds);
      onTracksUpdated(result.tracks, result.b2Status);
      onLoginSuccess(DIRECT_B2_ADMIN_TOKEN, `B2 · ${result.bucketName}`);
      onServerUrlChanged?.();
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : '';
      setLoginError(
        rawMsg && !/failed to fetch|networkerror/i.test(rawMsg)
          ? rawMsg
          : 'Không thể kết nối tới api.backblazeb2.com. Hãy kiểm tra mạng hoặc thử trên ứng dụng Android APK.'
      );
    } finally {
      setLoginLoading(false);
    }
  };

  const handleSaveB2Config = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setB2Saving(true);
    try {
      if (isDirectB2Session) {
        const existing = loadDirectB2Credentials();
        const nextCreds = {
          keyId: keyId.trim() || existing?.keyId || '',
          applicationKey: applicationKey.trim() || existing?.applicationKey || '',
          bucketName: bucketName.trim() || existing?.bucketName || '',
          bucketId: bucketId.trim() || existing?.bucketId || '',
        };
        if (!nextCreds.keyId || !nextCreds.applicationKey) {
          setFeedback({ type: 'error', text: 'Thiếu Key ID hoặc Application Key.' });
          return;
        }
        saveDirectB2Credentials(nextCreds);
        const result = await directB2SyncCatalog(nextCreds);
        setKeyId('');
        setApplicationKey('');
        onTracksUpdated(result.tracks, result.b2Status);
        setFeedback({
          type: 'success',
          text: `Đã kết nối thành công với Bucket "${result.bucketName}".`,
        });
        setShowB2Config(false);
        return;
      }

      const res = await fetch(resolveApiUrl('/api/admin/b2-config'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders(),
        },
        body: JSON.stringify({ keyId, applicationKey, bucketName, bucketId }),
      });
      const data = await readJsonResponse<{
        b2Status?: B2ConfigStatus;
        message?: string;
        error?: string;
      }>(res);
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
      if (isDirectB2Session) {
        const creds = loadDirectB2Credentials();
        if (!creds) throw new Error('Chưa có thông tin Backblaze B2.');
        await authorizeDirectB2(creds);
        setFeedback({ type: 'success', text: 'Kết nối trực tiếp Backblaze B2 thành công.' });
        return;
      }

      const res = await fetch(resolveApiUrl('/api/admin/b2-test'), {
        method: 'POST',
        headers: authHeaders(),
      });
      const data = await readJsonResponse<{ message?: string; error?: string }>(res);
      if (!res.ok) {
        setFeedback({ type: 'error', text: data.error || 'Kiểm tra kết nối thất bại.' });
        return;
      }
      setFeedback({ type: 'success', text: data.message || 'Kết nối Backblaze B2 thành công.' });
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
      if (isDirectB2Session) {
        const result = await directB2SyncCatalog();
        onTracksUpdated(result.tracks, result.b2Status);
        setFeedback({
          type: 'success',
          text: `Đã tự động cập nhật ${result.tracks.length} bài hát từ Bucket "${result.bucketName}".`,
        });
        return;
      }

      const endpoint = b2Status.configured ? '/api/admin/b2-sync' : '/api/admin/b2-reload-txt';
      const res = await fetch(resolveApiUrl(endpoint), {
        method: 'POST',
        headers: authHeaders(),
      });
      const data = await readJsonResponse<{
        tracks?: Track[];
        b2Status?: B2ConfigStatus;
        message?: string;
        error?: string;
      }>(res);
      if (!res.ok) {
        setFeedback({ type: 'error', text: data.error || 'Tự động cập nhật Backblaze B2 thất bại.' });
        return;
      }
      onTracksUpdated(data.tracks || tracks, data.b2Status);
      setFeedback({
        type: 'success',
        text: data.message || 'Đã lấy cấu hình Backblaze B2 và cập nhật thành công.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Lỗi mạng khi cập nhật Backblaze B2.',
      });
    } finally {
      setB2Syncing(false);
    }
  };

  const handleReloadFromServerTxt = async () => {
    setFeedback(null);
    setB2Syncing(true);
    try {
      const res = await fetch(resolveApiUrl('/api/admin/b2-reload-txt'), {
        method: 'POST',
        headers: authHeaders(),
      });
      const data = await readJsonResponse<{
        tracks?: Track[];
        b2Status?: B2ConfigStatus;
        message?: string;
        error?: string;
      }>(res);
      if (!res.ok) {
        setFeedback({
          type: 'error',
          text: data.error || 'Không thể lấy cấu hình từ tệp data/admin.txt.',
        });
        return;
      }
      onTracksUpdated(data.tracks || tracks, data.b2Status);
      setShowB2Config(false);
      setFeedback({
        type: 'success',
        text: data.message || 'Đã lấy cấu hình Backblaze B2 từ data/admin.txt và cập nhật.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Lỗi mạng khi nạp cấu hình từ tệp txt.',
      });
    } finally {
      setB2Syncing(false);
    }
  };

  const handleImportTxtFilePreLogin = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setLoginError('');
    setLoginLoading(true);
    try {
      const raw = await file.text();
      const parsed = parseB2ConfigFromTxtContent(raw);
      if (!parsed.keyId || !parsed.applicationKey) {
        setLoginError(
          'Tệp .txt chưa có b2_key_id (hoặc keyID) và b2_application_key (hoặc applicationKey).'
        );
        return;
      }
      setDirectKeyId(parsed.keyId);
      setDirectAppKey(parsed.applicationKey);
      setDirectBucketName(parsed.bucketName);
      setDirectBucketId(parsed.bucketId);
      setServerBaseUrl('');
      setServerUrlInput('');
      const result = await directB2SyncCatalog(parsed);
      onTracksUpdated(result.tracks, result.b2Status);
      onLoginSuccess(DIRECT_B2_ADMIN_TOKEN, `B2 · ${result.bucketName}`);
      onServerUrlChanged?.();
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : '';
      setLoginError(
        rawMsg && !/failed to fetch|networkerror/i.test(rawMsg)
          ? rawMsg
          : 'Không thể kết nối Backblaze B2 từ tệp cấu hình .txt vừa chọn.'
      );
    } finally {
      setLoginLoading(false);
    }
  };

  const handleImportTxtFileLoggedIn = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setFeedback(null);
    setB2Saving(true);
    try {
      const raw = await file.text();
      const parsed = parseB2ConfigFromTxtContent(raw);
      if (!parsed.keyId || !parsed.applicationKey) {
        setFeedback({
          type: 'error',
          text: 'Tệp .txt chưa có b2_key_id (hoặc keyID) và b2_application_key (hoặc applicationKey).',
        });
        return;
      }

      if (isDirectB2Session) {
        saveDirectB2Credentials(parsed);
        const result = await directB2SyncCatalog(parsed);
        onTracksUpdated(result.tracks, result.b2Status);
        setShowB2Config(false);
        setFeedback({
          type: 'success',
          text: `Đã nạp tệp .txt và đồng bộ ${result.tracks.length} bài hát (${result.bucketName}).`,
        });
        return;
      }

      const saveRes = await fetch(resolveApiUrl('/api/admin/b2-config'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders(),
        },
        body: JSON.stringify(parsed),
      });
      const saveData = await readJsonResponse<{
        b2Status?: B2ConfigStatus;
        message?: string;
        error?: string;
      }>(saveRes);
      if (!saveRes.ok) {
        setFeedback({ type: 'error', text: saveData.error || 'Lưu cấu hình từ tệp .txt thất bại.' });
        return;
      }

      const syncRes = await fetch(resolveApiUrl('/api/admin/b2-sync'), {
        method: 'POST',
        headers: authHeaders(),
      });
      const syncData = await readJsonResponse<{
        tracks?: Track[];
        b2Status?: B2ConfigStatus;
        message?: string;
        error?: string;
      }>(syncRes);

      if (syncRes.ok) {
        onTracksUpdated(syncData.tracks || tracks, syncData.b2Status || saveData.b2Status);
        setFeedback({
          type: 'success',
          text: syncData.message || saveData.message || 'Đã nạp tệp .txt và cập nhật danh sách nhạc.',
        });
      } else {
        onTracksUpdated(tracks, saveData.b2Status);
        setFeedback({ type: 'success', text: saveData.message || 'Đã lưu cấu hình từ tệp .txt.' });
      }
      setShowB2Config(false);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Không thể đọc hoặc áp dụng tệp .txt.',
      });
    } finally {
      setB2Saving(false);
    }
  };

  const handleFilesSelect = (fileList: FileList | File[] | null) => {
    if (!fileList || fileList.length === 0) return;
    const validFiles = Array.from(fileList).filter(
      (file) => AUDIO_EXT_REGEX.test(file.name) || file.type.startsWith('audio/')
    );

    if (validFiles.length === 0) {
      setFeedback({
        type: 'error',
        text: 'Không tìm thấy tệp âm thanh hợp lệ (MP3, FLAC, WAV, OGG, M4A, AAC).',
      });
      return;
    }

    setFeedback(null);
    setUploadQueue((prev) => {
      const baseQueue = prev.some((item) => item.status === 'pending' || item.status === 'error')
        ? prev.filter((item) => item.status !== 'done')
        : [];
      const existingKeys = new Set(
        baseQueue.map((item) => `${item.file.name}:${item.file.size}:${item.file.lastModified}`)
      );
      const added: UploadQueueItem[] = [];

      for (const file of validFiles) {
        const key = `${file.name}:${file.size}:${file.lastModified}`;
        if (!existingKeys.has(key)) {
          existingKeys.add(key);
          added.push({
            id: `${key}:${crypto.randomUUID().slice(0, 6)}`,
            file,
            status: 'pending',
          });
        }
      }

      const nextQueue = [...baseQueue, ...added];
      if (nextQueue.length === 1) {
        const meta = parseFilenameMeta(nextQueue[0].file.name);
        setUploadTitle(meta.title);
        setUploadArtist(meta.artist);
      } else if (nextQueue.length > 1) {
        setUploadTitle('');
        setUploadArtist('');
        setUploadCoverUrl('');
        setUploadLyrics('');
      }
      return nextQueue;
    });
  };

  const handleRemoveQueueItem = (id: string) => {
    if (uploading) return;
    setUploadQueue((prev) => {
      const nextQueue = prev.filter((item) => item.id !== id);
      if (nextQueue.length === 1) {
        const meta = parseFilenameMeta(nextQueue[0].file.name);
        setUploadTitle(meta.title);
        setUploadArtist(meta.artist);
      } else if (nextQueue.length === 0) {
        setUploadTitle('');
        setUploadArtist('');
      }
      return nextQueue;
    });
  };

  const handleClearQueue = () => {
    if (uploading) return;
    setUploadQueue([]);
    setUploadTitle('');
    setUploadArtist('');
    setUploadCoverUrl('');
    setUploadLyrics('');
    setUploadProgress(null);
  };

  const handleDropFiles = (e: DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
    if (uploading) return;
    handleFilesSelect(e.dataTransfer.files);
  };

  const handleUploadTrack = async (e: FormEvent) => {
    e.preventDefault();
    const pendingItems = uploadQueue.filter(
      (item) => item.status === 'pending' || item.status === 'error'
    );
    if (pendingItems.length === 0) {
      setFeedback({ type: 'error', text: 'Vui lòng chọn ít nhất một tệp nhạc trước khi tải lên.' });
      return;
    }

    const isSingleBatch = uploadQueue.length === 1 && pendingItems.length === 1;
    setFeedback(null);
    setUploading(true);
    setUploadProgress({ current: 0, total: pendingItems.length });

    let successCount = 0;
    let failCount = 0;
    let lastSuccessMessage = '';

    for (let i = 0; i < pendingItems.length; i += 1) {
      const item = pendingItems[i];
      setUploadProgress({ current: i + 1, total: pendingItems.length });
      setUploadQueue((prev) =>
        prev.map((q) => (q.id === item.id ? { ...q, status: 'uploading', error: undefined } : q))
      );

      try {
        if (isDirectB2Session) {
          const result = await directB2UploadTrack({
            file: item.file,
            title: isSingleBatch ? uploadTitle : undefined,
            artist: isSingleBatch ? uploadArtist : undefined,
            album: uploadAlbum,
            coverUrl: isSingleBatch ? uploadCoverUrl : undefined,
            lyrics: isSingleBatch ? uploadLyrics : undefined,
          });
          successCount += 1;
          lastSuccessMessage = result.message;
          onTracksUpdated(result.tracks, result.b2Status);
          setUploadQueue((prev) =>
            prev.map((q) => (q.id === item.id ? { ...q, status: 'done', error: undefined } : q))
          );
          continue;
        }

        const formData = new FormData();
        formData.append('audio', item.file);
        if (isSingleBatch) {
          formData.append('title', uploadTitle);
          formData.append('artist', uploadArtist);
          formData.append('album', uploadAlbum);
          if (uploadCoverUrl.trim()) formData.append('coverUrl', uploadCoverUrl.trim());
          if (uploadLyrics.trim()) formData.append('lyrics', uploadLyrics.trim());
        } else {
          if (uploadAlbum.trim()) formData.append('album', uploadAlbum.trim());
        }

        const res = await fetch(resolveApiUrl('/api/tracks'), {
          method: 'POST',
          headers: authHeaders(),
          body: formData,
        });
        const data = await readJsonResponse<{
          tracks: Track[];
          b2Status?: B2ConfigStatus;
          message?: string;
          error?: string;
        }>(res);
        if (!res.ok) {
          failCount += 1;
          setUploadQueue((prev) =>
            prev.map((q) =>
              q.id === item.id
                ? { ...q, status: 'error', error: data.error || 'Tải nhạc lên thất bại.' }
                : q
            )
          );
          continue;
        }

        successCount += 1;
        lastSuccessMessage = data.message || '';
        onTracksUpdated(data.tracks, data.b2Status);
        setUploadQueue((prev) =>
          prev.map((q) => (q.id === item.id ? { ...q, status: 'done', error: undefined } : q))
        );
      } catch (err) {
        failCount += 1;
        setUploadQueue((prev) =>
          prev.map((q) =>
            q.id === item.id
              ? {
                  ...q,
                  status: 'error',
                  error: err instanceof Error ? err.message : 'Lỗi mạng khi tải tệp lên.',
                }
              : q
          )
        );
      }
    }

    setUploading(false);
    setUploadProgress(null);

    if (failCount === 0) {
      setUploadQueue([]);
      setUploadTitle('');
      setUploadArtist('');
      setUploadAlbum('');
      setUploadCoverUrl('');
      setUploadLyrics('');
      setFeedback({
        type: 'success',
        text:
          successCount === 1 && lastSuccessMessage
            ? lastSuccessMessage
            : `Đã tải lên thành công ${successCount} bài hát${
                b2Status.configured ? ` lên Backblaze B2 (${b2Status.bucketName}).` : '.'
              }`,
      });
    } else {
      setFeedback({
        type: 'error',
        text: `Đã tải ${successCount}/${pendingItems.length} bài hát. Còn ${failCount} tệp gặp lỗi, bạn có thể nhấn tải lại.`,
      });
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
      if (isDirectB2Session) {
        const result = await directB2UpdateTrack(editingTrack, {
          title: editTitle,
          artist: editArtist,
          album: editAlbum,
          fileName: editFileName,
          coverUrl: editCoverUrl,
          lyrics: editLyrics,
        });
        onTracksUpdated(result.tracks, result.b2Status);
        setEditingTrack(null);
        setFeedback({ type: 'success', text: result.message });
        return;
      }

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
      const data = await readJsonResponse<{
        tracks: Track[];
        b2Status?: B2ConfigStatus;
        message?: string;
        error?: string;
      }>(res);
      if (!res.ok) {
        setFeedback({ type: 'error', text: data.error || 'Cập nhật bài hát thất bại.' });
        return;
      }
      onTracksUpdated(data.tracks, data.b2Status);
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
      if (isDirectB2Session) {
        const result = await directB2DetectCover(editingTrack);
        setEditCoverUrl(result.coverUrl);
        onTracksUpdated(result.tracks, result.b2Status);
        setFeedback({ type: 'success', text: result.message });
        return;
      }

      const res = await fetch(
        resolveApiUrl(`/api/tracks/${encodeURIComponent(editingTrack.id)}/detect-cover`),
        {
          method: 'POST',
          headers: authHeaders(),
        }
      );
      const data = await readJsonResponse<{
        coverUrl?: string;
        tracks: Track[];
        b2Status?: B2ConfigStatus;
        message?: string;
        error?: string;
      }>(res);
      if (!res.ok) {
        setFeedback({ type: 'error', text: data.error || 'Tự nhận cover thất bại.' });
        return;
      }
      setEditCoverUrl(data.coverUrl || '');
      onTracksUpdated(data.tracks, data.b2Status);
      setFeedback({ type: 'success', text: data.message || 'Đã nhận diện cover.' });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Lỗi mạng khi tự nhận cover.',
      });
    } finally {
      setDetectingCover(false);
    }
  };

  const handleDeleteTrack = async (track: Track) => {
    setBusyTrackId(track.id);
    setFeedback(null);
    try {
      if (isDirectB2Session) {
        const result = await directB2DeleteTrack(track);
        onTracksUpdated(result.tracks, result.b2Status);
        if (editingTrack?.id === track.id) setEditingTrack(null);
        setFeedback({ type: 'success', text: result.message });
        return;
      }

      const res = await fetch(resolveApiUrl(`/api/tracks/${encodeURIComponent(track.id)}`), {
        method: 'DELETE',
        headers: authHeaders(),
      });
      const data = await readJsonResponse<{
        tracks: Track[];
        b2Status?: B2ConfigStatus;
        message?: string;
        error?: string;
      }>(res);
      if (!res.ok) {
        setFeedback({ type: 'error', text: data.error || 'Xóa bài hát thất bại.' });
        return;
      }
      onTracksUpdated(data.tracks, data.b2Status);
      if (editingTrack?.id === track.id) setEditingTrack(null);
      setFeedback({ type: 'success', text: data.message || 'Đã xóa bài hát.' });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Lỗi mạng khi xóa bài hát.',
      });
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
      const data = await readJsonResponse<{
        tracks: Track[];
        b2Status?: B2ConfigStatus;
        message?: string;
        error?: string;
      }>(res);
      if (!res.ok) {
        setFeedback({ type: 'error', text: data.error || 'Đẩy bài hát lên Backblaze B2 thất bại.' });
        return;
      }
      onTracksUpdated(data.tracks, data.b2Status);
      setFeedback({ type: 'success', text: data.message || 'Đã đẩy bài hát lên Backblaze B2.' });
    } catch {
      setFeedback({ type: 'error', text: 'Lỗi mạng khi đẩy tệp lên Backblaze B2.' });
    } finally {
      setBusyTrackId(null);
    }
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    if (!/^\d{4}$/.test(newAdminPassword)) {
      setFeedback({ type: 'error', text: 'Mật khẩu mới phải gồm đúng 4 chữ số (0-9).' });
      return;
    }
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
      setFeedback({ type: 'success', text: data.message || 'Đã cập nhật mật khẩu quản trị.' });
    } catch {
      setFeedback({ type: 'error', text: 'Lỗi mạng khi đổi mật khẩu.' });
    } finally {
      setChangingPass(false);
    }
  };

  if (!adminToken) {
    return (
      <div className="max-w-lg mx-auto py-6 sm:py-8">
        <div
          style={surfaceStyle}
          className="rounded-2xl border border-slate-200/80 p-6 sm:p-7 shadow-sm space-y-5"
        >
          <div className="space-y-1">
            <h2 className="text-xl font-bold text-slate-900">Quản trị kho nhạc</h2>
            <p className="text-xs sm:text-sm text-slate-500">
              Đăng nhập quản trị hoặc cấu hình máy chủ TNhac & kết nối trực tiếp Backblaze B2.
            </p>
          </div>

          <div className="grid grid-cols-2 rounded-xl bg-slate-100 p-1 text-xs font-medium">
            <button
              type="button"
              onClick={() => {
                setAdminEntryTab('login');
                setLoginError('');
              }}
              className={`py-2 px-2 rounded-lg transition-colors ${
                adminEntryTab === 'login'
                  ? 'bg-white text-sky-700 shadow-xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Đăng nhập
            </button>
            <button
              type="button"
              onClick={() => {
                setAdminEntryTab('config');
                setLoginError('');
              }}
              className={`py-2 px-2 rounded-lg transition-colors ${
                adminEntryTab === 'config'
                  ? 'bg-white text-sky-700 shadow-xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Cấu hình Backblaze
            </button>
          </div>

          {adminEntryTab === 'login' ? (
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
                  Mật khẩu quản trị (4 chữ số)
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  pattern="[0-9]{4}"
                  minLength={4}
                  maxLength={4}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  placeholder="Nhập 4 chữ số (0-9)"
                  required
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 bg-white/90 text-slate-900 focus:outline-none focus:border-sky-600 tracking-widest"
                />
              </div>

              {loginError && (
                <p role="alert" className="text-xs font-semibold text-red-600 leading-relaxed">
                  {loginError}
                </p>
              )}

              <button
                type="submit"
                disabled={loginLoading}
                className="w-full py-2.5 px-4 text-sm font-semibold rounded-xl bg-sky-600 text-white hover:bg-sky-700 disabled:opacity-60 transition-colors"
              >
                {loginLoading ? 'Đang xác thực...' : 'Đăng nhập quản trị'}
              </button>

              <div className="pt-1 flex items-center justify-between gap-2 text-xs text-slate-500">
                <span className="truncate">
                  {getServerBaseUrl()
                    ? `Máy chủ: ${getServerBaseUrl()}`
                    : isCapacitorNative()
                      ? 'Chưa đặt URL máy chủ'
                      : 'Máy chủ mặc định cùng nguồn'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setAdminEntryTab('config');
                    setLoginError('');
                  }}
                  className="inline-flex items-center gap-1 text-sky-700 hover:underline font-medium shrink-0"
                >
                  <Server className="w-3.5 h-3.5" />
                  <span>Cấu hình Backblaze</span>
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-5">
              {/* Section 1: Địa chỉ máy chủ TNhac (Server URL) */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                  <Server className="w-3.5 h-3.5 text-sky-600" />
                  <span>Địa chỉ máy chủ TNhac (Server URL)</span>
                </div>
                <input
                  type="url"
                  value={serverUrlInput}
                  onChange={(e) => setServerUrlInput(e.target.value)}
                  placeholder="http://192.168.1.x:3000 hoặc https://ten-mien.com"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 bg-white text-slate-900 focus:outline-none focus:border-sky-600"
                />
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-500">
                    Để trống nếu chạy cùng nguồn web
                  </span>
                  <button
                    type="button"
                    onClick={handleSaveServerUrlConfig}
                    disabled={serverConfigTesting}
                    className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-60 shrink-0"
                  >
                    {serverConfigTesting ? 'Đang kiểm tra...' : 'Lưu & Kiểm tra'}
                  </button>
                </div>
                {serverConfigStatus && (
                  <p
                    className={`text-xs font-medium ${
                      serverConfigStatus.type === 'success' ? 'text-emerald-700' : 'text-red-600'
                    }`}
                  >
                    {serverConfigStatus.text}
                  </p>
                )}
              </div>

              {/* Section 2: Trực tiếp Backblaze B2 */}
              <form
                onSubmit={handleDirectB2Login}
                className="rounded-xl border border-slate-200 bg-white p-4 space-y-3.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                    <Cloud className="w-4 h-4 text-sky-600" />
                    <span>Trực tiếp Backblaze B2</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => directTxtInputRef.current?.click()}
                    disabled={loginLoading}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-lg border border-sky-200 bg-sky-50 text-sky-700 hover:bg-sky-100 disabled:opacity-50 transition-colors"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>Nạp tệp .txt</span>
                  </button>
                  <input
                    ref={directTxtInputRef}
                    type="file"
                    accept=".txt,text/plain"
                    onChange={handleImportTxtFilePreLogin}
                    className="hidden"
                  />
                </div>
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  Kết nối thẳng tới Backblaze B2 hoặc chọn tệp cấu hình .txt trên máy để tự động nạp và đồng bộ kho nhạc.
                </p>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Backblaze Key ID (keyID)
                  </label>
                  <input
                    type="text"
                    value={directKeyId}
                    onChange={(e) => setDirectKeyId(e.target.value)}
                    placeholder="Ví dụ: 0044xxxxxxxx0001"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    required
                    className="w-full px-3 py-2 text-xs font-mono rounded-xl border border-slate-200 bg-white text-slate-900 focus:outline-none focus:border-sky-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Application Key
                  </label>
                  <div className="relative">
                    <input
                      type={showDirectAppKey ? 'text' : 'password'}
                      value={directAppKey}
                      onChange={(e) => setDirectAppKey(e.target.value)}
                      placeholder="Bắt đầu bằng K004... / K005..."
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      required
                      className="w-full pl-3 pr-9 py-2 text-xs font-mono rounded-xl border border-slate-200 bg-white text-slate-900 focus:outline-none focus:border-sky-600"
                    />
                    <button
                      type="button"
                      onClick={() => setShowDirectAppKey((v) => !v)}
                      aria-label={showDirectAppKey ? 'Ẩn Application Key' : 'Hiện Application Key'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
                    >
                      {showDirectAppKey ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Tên Bucket (tùy chọn)
                    </label>
                    <input
                      type="text"
                      value={directBucketName}
                      onChange={(e) => setDirectBucketName(e.target.value)}
                      placeholder="Nhac"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white text-slate-900 focus:outline-none focus:border-sky-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Bucket ID (tùy chọn)
                    </label>
                    <input
                      type="text"
                      value={directBucketId}
                      onChange={(e) => setDirectBucketId(e.target.value)}
                      placeholder="Tự nhận nếu trống"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      className="w-full px-3 py-2 text-xs font-mono rounded-xl border border-slate-200 bg-white text-slate-900 focus:outline-none focus:border-sky-600"
                    />
                  </div>
                </div>

                {loginError && (
                  <p className="text-xs font-medium text-red-600 leading-relaxed">{loginError}</p>
                )}

                <button
                  type="submit"
                  disabled={loginLoading}
                  className="w-full py-2.5 px-4 text-xs font-semibold rounded-xl bg-sky-600 text-white hover:bg-sky-700 disabled:opacity-60 transition-colors"
                >
                  {loginLoading ? 'Đang kết nối Backblaze B2...' : 'Kết nối trực tiếp Backblaze B2'}
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Admin Top Header Strip */}
      <div
        style={surfaceStyle}
        className="rounded-2xl border border-slate-200/80 px-6 py-4 flex flex-wrap items-center justify-between gap-4"
      >
        <div className="space-y-1.5">
          <h2 className="text-lg font-bold text-slate-900">
            Quản trị kho nhạc & Backblaze B2
          </h2>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 font-medium">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>Trạng thái đăng nhập: Đã đăng nhập ({adminUsername || 'admin'})</span>
            </span>
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg border font-medium ${
                b2Status.configured
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                  : 'bg-amber-50 border-amber-200 text-amber-700'
              }`}
            >
              <Cloud
                className={`w-3.5 h-3.5 shrink-0 ${
                  b2Status.configured ? 'text-emerald-600' : 'text-amber-600'
                }`}
              />
              <span>
                Trạng thái kết nối Backblaze B2:{' '}
                {b2Status.configured
                  ? `Đã kết nối (${b2Status.bucketName || 'Bucket mặc định'})`
                  : 'Chưa cấu hình khóa API'}
              </span>
            </span>
            {b2Status.lastSyncedAt && (
              <span className="text-slate-500">
                Đồng bộ gần nhất: {new Date(b2Status.lastSyncedAt).toLocaleString('vi-VN')}
              </span>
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
            disabled={b2Syncing || (isDirectB2Session && !b2Status.configured)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-xl bg-sky-600 text-white hover:bg-sky-700 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${b2Syncing ? 'animate-spin' : ''}`} />
            <span>{b2Syncing ? 'Đang cập nhật...' : 'Tự động cập nhật'}</span>
          </button>

          {!isDirectB2Session && (
            <button
              type="button"
              onClick={() => setShowPassForm((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 transition-colors whitespace-nowrap shrink-0"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>Đổi mật khẩu</span>
            </button>
          )}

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

      {/* Logged-in quick action guide */}
      <div
        style={surfaceStyle}
        className="rounded-2xl border border-sky-200/90 bg-sky-50/70 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3"
      >
        <p className="text-xs sm:text-sm font-medium text-slate-800">
          Bấm vào để cấu hình server, upload, sửa, xóa
        </p>
        <button
          type="button"
          onClick={() => setShowB2Config((v) => !v)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl bg-sky-600 text-white hover:bg-sky-700 transition-colors whitespace-nowrap shrink-0"
        >
          <Cloud className="w-3.5 h-3.5" />
          <span>Cấu hình Backblaze</span>
        </button>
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
          className="rounded-2xl border border-slate-200/80 p-5 flex flex-wrap items-end gap-3"
        >
          <div className="flex-1 min-w-[220px]">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Mật khẩu quản trị mới (4 chữ số, lưu vào data/admin.txt)
            </label>
            <input
              type="password"
              inputMode="numeric"
              pattern="[0-9]{4}"
              minLength={4}
              maxLength={4}
              value={newAdminPassword}
              onChange={(e) => setNewAdminPassword(e.target.value.replace(/\D/g, '').slice(0, 4))}
              placeholder="Nhập đúng 4 chữ số"
              required
              className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 bg-white text-slate-900 focus:outline-none focus:border-sky-600 tracking-widest"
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

      {/* Server URL + Backblaze B2 Connection Settings */}
      {showB2Config && (
        <form
          onSubmit={handleSaveB2Config}
          style={surfaceStyle}
          className="rounded-2xl border border-slate-200/80 p-6 space-y-5"
        >
          <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4 space-y-2.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
              <Server className="w-3.5 h-3.5 text-sky-600" />
              <span>Địa chỉ máy chủ TNhac (Server URL)</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="url"
                value={serverUrlInput}
                onChange={(e) => setServerUrlInput(e.target.value)}
                placeholder="http://192.168.1.x:3000 hoặc https://ten-mien.com"
                className="flex-1 min-w-[220px] px-3 py-2 text-xs rounded-lg border border-slate-200 bg-white text-slate-900 focus:outline-none focus:border-sky-600"
              />
              <button
                type="button"
                onClick={handleSaveServerUrlConfig}
                disabled={serverConfigTesting}
                className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-60 shrink-0"
              >
                {serverConfigTesting ? 'Đang kiểm tra...' : 'Lưu & Kiểm tra Server'}
              </button>
            </div>
            {serverConfigStatus && (
              <p
                className={`text-xs font-medium ${
                  serverConfigStatus.type === 'success' ? 'text-emerald-700' : 'text-red-600'
                }`}
              >
                {serverConfigStatus.text}
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Kết nối Backblaze B2 Cloud Storage
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Tự động lấy từ tệp data/admin.txt khi đăng nhập hoặc chọn tệp .txt / nhập thủ công bên dưới.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {!isDirectB2Session && (
                <button
                  type="button"
                  onClick={handleReloadFromServerTxt}
                  disabled={b2Syncing}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-sky-200 bg-sky-50 hover:bg-sky-100 text-sky-700 disabled:opacity-50"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>{b2Syncing ? 'Đang nạp...' : 'Lấy từ admin.txt & Cập nhật'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => adminTxtInputRef.current?.click()}
                disabled={b2Saving}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 disabled:opacity-50"
              >
                <FileText className="w-3.5 h-3.5 text-sky-600" />
                <span>Chọn tệp .txt</span>
              </button>
              <input
                ref={adminTxtInputRef}
                type="file"
                accept=".txt,text/plain"
                onChange={handleImportTxtFileLoggedIn}
                className="hidden"
              />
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
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-slate-200 bg-white text-slate-900 focus:outline-none focus:border-sky-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Application Key
              </label>
              <div className="relative">
                <input
                  type={showB2AppKey ? 'text' : 'password'}
                  value={applicationKey}
                  onChange={(e) => setApplicationKey(e.target.value)}
                  placeholder={
                    b2Status.hasApplicationKey
                      ? `${b2Status.appKeyMasked || '••••••••'} (đã nhúng sẵn trên máy chủ)`
                      : 'K004...'
                  }
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  className="w-full pl-3 pr-9 py-2 text-sm font-mono rounded-xl border border-slate-200 bg-white text-slate-900 focus:outline-none focus:border-sky-600"
                />
                <button
                  type="button"
                  onClick={() => setShowB2AppKey((v) => !v)}
                  aria-label={showB2AppKey ? 'Ẩn Application Key' : 'Hiện Application Key'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
                >
                  {showB2AppKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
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
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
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
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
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
          className="lg:col-span-4 rounded-2xl border border-slate-200/80 p-6 space-y-4"
        >
          <div>
            <h3 className="text-base font-semibold text-slate-900">Tải nhạc lên</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {b2Status.configured
                ? `Tệp sẽ được tải thẳng lên Backblaze B2 (${b2Status.bucketName}).`
                : 'Chưa kết nối Backblaze B2: tệp sẽ lưu nội bộ và có thể đẩy lên B2 sau.'}
            </p>
          </div>

          <label
            onDragOver={(e) => {
              e.preventDefault();
              if (!uploading) setIsDragOver(true);
            }}
            onDragLeave={() => setIsDragOver(false)}
            onDrop={handleDropFiles}
            className={`flex flex-col items-center justify-center gap-1.5 px-4 py-5 rounded-xl border border-dashed cursor-pointer transition-colors text-center ${
              isDragOver
                ? 'border-sky-600 bg-sky-50/60'
                : 'border-slate-300 hover:border-sky-500 hover:bg-sky-50/30'
            } ${uploading ? 'opacity-60 pointer-events-none' : ''}`}
          >
            <Upload className="w-5 h-5 text-sky-600" />
            <span className="text-xs font-medium text-slate-700">
              {uploadQueue.length === 0
                ? 'Chọn hoặc kéo thả nhiều tệp MP3, FLAC, WAV, OGG, M4A'
                : `Thêm tệp khác (${uploadQueue.length} tệp đã chọn)`}
            </span>
            <span className="text-[11px] text-slate-400">
              Hỗ trợ chọn nhiều bài cùng lúc · Tự nhận ID3 & ảnh bìa
            </span>
            <input
              type="file"
              multiple
              disabled={uploading}
              accept=".mp3,.flac,.wav,.ogg,.m4a,.aac,.webm,.opus,audio/*"
              onChange={(e) => {
                handleFilesSelect(e.target.files);
                e.currentTarget.value = '';
              }}
              className="sr-only"
            />
          </label>

          {uploadQueue.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-600">
                <span className="font-medium tabular-nums">
                  Hàng đợi: {uploadQueue.length} tệp (
                  <span className="font-mono">
                    {formatFileSize(uploadQueue.reduce((sum, item) => sum + item.file.size, 0))}
                  </span>
                  )
                </span>
                {!uploading && (
                  <button
                    type="button"
                    onClick={handleClearQueue}
                    className="text-slate-400 hover:text-rose-600 transition-colors"
                  >
                    Xóa tất cả
                  </button>
                )}
              </div>

              <div className="max-h-48 overflow-y-auto divide-y divide-slate-100 rounded-xl border border-slate-200/80 bg-white/80">
                {uploadQueue.map((item) => (
                  <div
                    key={item.id}
                    className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      {item.status === 'uploading' ? (
                        <Loader2 className="w-3.5 h-3.5 text-sky-600 animate-spin shrink-0" />
                      ) : item.status === 'done' ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      ) : item.status === 'error' ? (
                        <AlertCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                      ) : (
                        <FileAudio className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium text-slate-800">{item.file.name}</p>
                        <p className="text-[11px] font-mono text-slate-400 truncate">
                          {formatFileSize(item.file.size)}
                          {item.status === 'uploading' && ' · Đang tải...'}
                          {item.status === 'done' && ' · Hoàn tất'}
                          {item.status === 'error' && (
                            <span className="text-rose-600 font-sans">
                              {' '}
                              · {item.error || 'Lỗi'}
                            </span>
                          )}
                        </p>
                      </div>
                    </div>

                    {!uploading && item.status !== 'uploading' && (
                      <button
                        type="button"
                        onClick={() => handleRemoveQueueItem(item.id)}
                        aria-label={`Xóa ${item.file.name}`}
                        className="p-1 text-slate-400 hover:text-rose-600 shrink-0"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>

              {uploading && uploadProgress && (
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-sky-700 font-medium tabular-nums">
                    <span>
                      Đang tải {uploadProgress.current}/{uploadProgress.total} tệp...
                    </span>
                    <span className="font-mono">
                      {Math.round((uploadProgress.current / uploadProgress.total) * 100)}%
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-slate-200 overflow-hidden">
                    <div
                      className="h-full bg-sky-600 transition-all duration-300"
                      style={{
                        width: `${Math.round((uploadProgress.current / uploadProgress.total) * 100)}%`,
                      }}
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {uploadQueue.length <= 1 ? (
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
          ) : (
            <div className="space-y-3">
              <p className="text-xs text-slate-500 leading-relaxed">
                Khi tải nhiều tệp cùng lúc, mỗi bài hát sẽ tự đọc tên, ca sĩ, lời nhạc (ID3) và tự nhận ảnh bìa riêng.
              </p>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Album chung (tùy chọn)
                </label>
                <input
                  type="text"
                  value={uploadAlbum}
                  onChange={(e) => setUploadAlbum(e.target.value)}
                  placeholder="Để trống để tự nhận theo từng bài"
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 bg-white text-slate-900 focus:outline-none focus:border-sky-600"
                />
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={
              uploading ||
              !uploadQueue.some((item) => item.status === 'pending' || item.status === 'error')
            }
            className="w-full py-2.5 px-4 text-sm font-semibold rounded-xl bg-sky-600 text-white hover:bg-sky-700 disabled:opacity-50 transition-colors"
          >
            {uploading && uploadProgress
              ? `Đang tải lên (${uploadProgress.current}/${uploadProgress.total})...`
              : uploading
                ? 'Đang tải lên...'
                : uploadQueue.length > 1
                  ? b2Status.configured
                    ? `Tải ${uploadQueue.filter((i) => i.status !== 'done').length} tệp lên Backblaze`
                    : `Tải ${uploadQueue.filter((i) => i.status !== 'done').length} tệp lên kho nhạc`
                  : b2Status.configured
                    ? 'Tải lên & Đồng bộ Backblaze'
                    : 'Tải lên kho nhạc'}
          </button>
        </form>

        {/* Track Management Table */}
        <div
          style={surfaceStyle}
          className="lg:col-span-8 rounded-2xl border border-slate-200/80 overflow-hidden"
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
                      className="min-w-0 flex-1 flex items-center gap-3 text-left"
                    >
                      <img
                        src={
                          isDirectB2Session
                            ? track.coverUrl && !track.coverUrl.startsWith('/api/')
                              ? track.coverUrl
                              : '/src/assets/images/cover_default_vinyl_1796010501924.jpg'
                            : resolveApiUrl(
                                track.coverUrl ||
                                  `/api/tracks/${encodeURIComponent(track.id)}/cover`
                              )
                        }
                        alt={track.title}
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          e.currentTarget.src = '/src/assets/images/cover_default_vinyl_1796010501924.jpg';
                        }}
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
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/25 backdrop-blur-[2px]"
          onClick={() => setEditingTrack(null)}
        >
          <form
            onSubmit={handleSaveEdit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-2xl bg-white border border-slate-200 shadow-xl p-6 space-y-4"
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
}
